import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { assertIntegrationEnvironment } from '../../backend/src/config/integrationGuard.js';
assertIntegrationEnvironment(process.env);
if (process.env.BROWSER_TEST_AUTHORIZED !== 'true') throw new Error('Use the guarded browser launcher');
let db: typeof import('../../backend/src/db.js').prisma;
const owner = process.env.BROWSER_OWNER_ID!;
async function shot(page: Page, name: string) {
  if (name === 'scheduled-desktop' || name === 'sent-desktop') {
    const measurements = await page.evaluate(() => Object.fromEntries(['.sidebar','.profile','.compose-button','.folder-navigation','.mail-main','.mail-toolbar','.mail-toolbar-inner','.search-box','.mail-list','.mail-list tbody tr'].map(selector => {
      const el = document.querySelector(selector)!; const r = el.getBoundingClientRect(); const c = getComputedStyle(el);
      return [selector,{width:r.width,height:r.height,x:r.x,y:r.y,padding:c.padding,gap:c.gap,borderRadius:c.borderRadius}];
    })));
    writeFileSync(resolve(`artifacts/browser-verification/current/${name}-measurements.json`),JSON.stringify(measurements,null,2));
    for (const [selector,width,height] of [['.sidebar',260,900],['.profile',236,56],['.compose-button',236,34],['.folder-navigation',236,36],['.mail-main',1180,900],['.mail-toolbar',1180,58],['.mail-toolbar-inner',756,38],['.search-box',672,38],['.mail-list',1148,undefined],['.mail-list tbody tr',1148,56]] as const) {
      expect(measurements[selector].width,selector+' width').toBe(width);
      if(height !== undefined && selector !== '.mail-main') expect(measurements[selector].height,selector+' height').toBe(height);
    }
  }
  await page.screenshot({ path: resolve(`artifacts/browser-verification/current/${name}.png`), fullPage: false });
}
async function openCompose(page: Page) { await page.getByRole('button', { name: 'Compose', exact: true }).click(); await expect(page.getByRole('dialog', { name: 'Compose New Email' })).toBeVisible(); }
async function fields(page: Page, subject = `Browser campaign ${randomUUID()}`) { await page.getByLabel('To', { exact: true }).fill('recipient@example.test'); await page.getByLabel('Subject', { exact: true }).fill(subject); await page.getByLabel('Email body', { exact: true }).fill('A controlled browser-test message. No SMTP worker is running.'); return subject; }
test.beforeAll(async () => { ({ prisma: db } = await import('../../backend/src/db.js')); });
test.afterAll(async () => { await (await import('../../backend/src/queues/redis.js')).closeRedisConnections(); await db.$disconnect(); });
test.beforeEach(async ({ context }) => {
  const token = randomUUID(); const { hashToken } = await import('../../backend/src/services/crypto.js');
  await db.session.create({ data: { userId: owner, tokenHash: hashToken(token), expiresAt: new Date(Date.now()+600000) } });
  await context.addCookies([{ name: 'outreachos_session', value: token, url: 'http://127.0.0.1:4100', httpOnly: true, sameSite: 'Lax' }]);
  await context.route('**/*', (route) => { const url = new URL(route.request().url()); return ['127.0.0.1','localhost'].includes(url.hostname) || ['data:','blob:'].includes(url.protocol) ? route.continue() : route.abort(); });
});
test('login, protected routing, profile and genuine logout', async ({ page, context }) => {
  await context.clearCookies(); await page.goto('/dashboard'); await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('heading', { name: 'Login', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Login with Google' })).toHaveAttribute('href', 'http://127.0.0.1:4100/api/auth/google');
  await shot(page,'login-desktop'); await page.goto('/login?auth=invalid_state'); await expect(page.getByText(/expired or has already/)).toBeVisible(); await shot(page,'login-error'); await page.getByRole('link',{name:'Login with Google'}).click(); await expect(page).toHaveURL(/auth=unavailable/); await expect(page.getByText(/Google sign-in is not configured/)).toBeVisible(); await shot(page,'login-unavailable');
});
test('profile, folders, status distinctions, pagination and details use actual backend records', async ({ page }) => {
  await page.goto('/dashboard'); await expect(page.getByText('Oliver Brown', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Deferred', { exact: true })).toBeVisible(); await expect(page.getByText(/Times shown in|Your local time/)).toHaveCount(0);
  await shot(page,'scheduled-desktop'); await page.getByRole('button', { name: 'Next', exact: true }).click(); await expect(page.getByText('2 / 2')).toBeVisible();
  await page.getByRole('button', { name: /^Sent/ }).click(); await expect(page.getByText('Failed', { exact: true })).toBeVisible(); await expect(page.getByText('Uncertain - review required', { exact: true })).toBeVisible(); await shot(page,'sent-desktop');
  await page.getByRole('button', { name: /^Open email to/ }).first().click(); await expect(page.getByRole('dialog')).toBeVisible(); await expect(page.getByRole('dialog').getByText(/Hi there, just wanted/)).toBeVisible(); await shot(page,'email-detail');
  await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Queue monitor' })).toHaveCount(0);
});
test('CSV/text parsing, recipient counts, invalid files and compose validation', async ({ page }) => {
  await page.goto('/dashboard'); await openCompose(page); await page.getByRole('button', { name: 'Schedule emails', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('Add a sender');
  await page.locator('input[type=file][accept*="text/csv"]').setInputFiles({ name: 'contacts.csv', mimeType: 'text/csv', buffer: Buffer.from('\uFEFFName,Email\r\n"Brown, Oliver",ONE@example.test\r\nSarah,two@example.test\r\nDuplicate,one@example.test\r\nInvalid,broken') });
  await expect(page.getByText('2 valid recipients', { exact: true })).toBeVisible(); await expect(page.getByText('1 duplicate removed')).toBeVisible(); await expect(page.getByText('1 invalid: broken')).toBeVisible();
  await page.locator('input[type=file][accept*="text/csv"]').setInputFiles({ name: 'contacts.txt', mimeType: 'text/plain', buffer: Buffer.from('one@example.test\n two@example.test;one@example.test') });
  await expect(page.getByText('2 valid recipients', { exact: true })).toBeVisible();
  await page.locator('input[type=file][accept*="text/csv"]').setInputFiles({ name: 'image.png', mimeType: 'image/png', buffer: Buffer.from('not a recipient list') }); await expect(page.getByRole('alert')).toContainText('CSV or text file');
  await shot(page,'compose-desktop'); await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.getByRole('button', { name: 'Compose', exact: true })).toBeFocused();
});
test('schedules once after double click and displays accepted queue handoff feedback', async ({ page }) => {
  await page.goto('/dashboard'); await openCompose(page); const subject = await fields(page);
  let requests = 0; await page.route('**/api/emails/schedule', async (route) => { requests++; await new Promise((r)=>setTimeout(r,150)); await route.continue(); });
  await page.getByRole('button', { name: 'Schedule emails', exact: true }).dblclick();
  await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.getByRole('status').filter({ hasText: /saved|accepted/i })).toBeVisible();
  expect(requests).toBe(1); expect(await db.email.count({ where: { ownerId: owner, subject } })).toBe(1);
  await expect(page.getByRole('button', { name: subject, exact: true })).toBeVisible();
});
test('preserves exact payload/key after an accepted response is lost, including reopening compose', async ({ page }) => {
  await page.goto('/dashboard'); await openCompose(page); const subject = await fields(page); const requests: any[] = []; let first = true;
  await page.route('**/api/emails/schedule', async (route) => {
    requests.push(route.request().postDataJSON());
    if (first) { first = false; await route.fetch(); await route.abort('failed'); } else await route.continue();
  });
  await page.getByRole('button', { name: 'Schedule emails', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('response was interrupted');
  await expect(page.getByLabel('Subject', { exact: true })).toBeDisabled(); await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await openCompose(page); await expect(page.getByLabel('Subject', { exact: true })).toHaveValue(subject);
  await page.getByRole('button', { name: 'Retry saved request' }).click(); await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(requests).toHaveLength(2); expect(requests[1]).toEqual(requests[0]); expect(await db.email.count({ where: { ownerId: owner, subject } })).toBe(1);
});
test('conflict feedback requires explicit review before a new idempotency key', async ({ page }) => {
  await page.goto('/dashboard'); await openCompose(page); await fields(page);
  await page.route('**/api/emails/schedule', (route) => route.fulfill({ status:409, contentType:'application/json', body:JSON.stringify({error:'Idempotency conflict'}) }));
  await page.getByRole('button', { name:'Schedule emails', exact:true }).click(); await expect(page.getByRole('alert')).toContainText('request key belongs');
  await page.getByRole('button', { name:'Create a new request after review' }).click(); await expect(page.getByLabel('Subject',{exact:true})).toBeEnabled();
});
test('sender creation, selection and independent account configuration use real owned APIs', async ({ page }) => {
  await page.goto('/dashboard'); await page.getByRole('button',{name:'Workspace settings'}).click(); await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button',{name:'＋ Add sender',exact:true}).click();
  await page.getByLabel('Sender name',{exact:true}).fill('Browser sender'); await page.getByLabel('Sender email',{exact:true}).fill(`browser-${randomUUID()}@example.test`);
  await page.getByLabel('Use an independent Ethereal SMTP account').check(); await page.getByLabel('Ethereal username',{exact:true}).fill('test-only-username'); await page.getByLabel('Ethereal password',{exact:true}).fill('test-only-password');
  await expect(page.getByLabel('Ethereal password',{exact:true})).toHaveAttribute('type','password'); await page.getByRole('button',{name:'Save sender',exact:true}).click();
  await expect(page.getByText('Independent Ethereal account',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'SMTP & limits',exact:true}).click(); await expect(page.getByLabel('Ethereal password',{exact:true})).toHaveValue(''); await shot(page,'sender-settings');
  await page.keyboard.press('Escape'); await openCompose(page); await expect(page.getByLabel('Sender',{exact:true}).getByRole('option',{name:/Browser sender/})).toHaveCount(1);
});
test('real Elasticsearch search, empty state, reset, stale responses and service errors', async ({ page }) => {
  await page.goto('/dashboard'); const search = page.getByRole('searchbox',{name:'Search emails'}); await search.fill('Meeting follow-up'); await expect(page.getByRole('button',{name:'Meeting follow-up',exact:true}).first()).toBeVisible(); await shot(page,'search-results');
  await search.fill('nomatcheszzq9vxp'); await expect(page.getByRole('heading',{name:'No matching emails'})).toBeVisible(); await shot(page,'search-empty');
  await page.getByRole('button',{name:'Clear search'}).click(); await expect(search).toHaveValue('');
  await page.route('**/api/search/emails?**', async(route)=> { if(new URL(route.request().url()).searchParams.get('q')==='slow'){ await new Promise(r=>setTimeout(r,700)); await route.fulfill({json:{items:[{id:'stale',recipientEmail:'stale@example.test',subject:'STALE RESPONSE',status:'sent',scheduledTime:new Date().toISOString()}],total:1}}).catch(()=>{}); } else await route.continue(); });
  await search.fill('slow'); await expect(page.getByRole('status',{name:'Loading',exact:true}).first()).toBeVisible(); await shot(page,'search-loading'); await search.fill('nomatcheszzq9vxp'); await expect(page.getByRole('heading',{name:'No matching emails'})).toBeVisible(); await page.waitForTimeout(800); await expect(page.getByText('STALE RESPONSE')).toHaveCount(0);
  await page.unroute('**/api/search/emails?**'); await page.route('**/api/search/emails?**', (route)=>route.fulfill({status:503,json:{error:'Controlled search outage'}})); await search.fill('outage'); await expect(page.getByRole('alert')).toContainText('Search is temporarily unavailable'); await shot(page,'search-error');
});
test('Slack channel changes, disconnect and reconnect status use real owner-scoped records', async ({ page }) => {
  const { saveSlackConnection, changeSlackConnection } = await import('../../backend/src/services/slackConnections.js');
  const connection = await saveSlackConnection(owner,{teamId:`T${randomUUID().replaceAll('-','').slice(0,10)}`,teamName:'Outbox Test Workspace',token:'xoxb-test-only-token'},db); await changeSlackConnection(owner,connection.id,'C123456789',db);
  await page.goto('/dashboard'); await page.getByRole('button',{name:'Workspace settings'}).click(); await expect(page.getByText(/Outbox Test Workspace · Connected/)).toBeVisible();
  await page.getByLabel('Slack channel for Outbox Test Workspace').fill('C987654321'); await page.getByRole('button',{name:'Save channel',exact:true}).click(); await expect.poll(async()=>(await db.slackConnection.findUniqueOrThrow({where:{id:connection.id}})).channelId).toBe('C987654321'); await shot(page,'slack-settings');
  await page.getByRole('button',{name:'Disconnect',exact:true}).click(); await expect(page.getByText(/Outbox Test Workspace · Disconnected/)).toBeVisible(); await expect(page.getByRole('link',{name:'Reconnect Slack'})).toHaveAttribute('href','http://127.0.0.1:4100/api/auth/slack'); await page.getByRole('link',{name:'Reconnect Slack'}).click(); await expect(page.getByText(/Slack OAuth is not configured yet/)).toBeVisible(); await shot(page,'slack-unavailable');
});
test('polling reflects persisted retry/deferred state without page reload', async ({ page }) => {
  await page.goto('/dashboard'); const id=process.env.BROWSER_SEEDED_EMAIL!;
  await db.email.update({where:{id},data:{status:'retry_wait',nextAttemptAt:new Date(Date.now()+10800000)}}); await db.emailIndexOutbox.create({data:{userId:owner,emailId:id}});
  await expect(page.getByText('Retrying',{exact:true})).toBeVisible({timeout:12000});
});
test('ordinary users cannot access Bull Board; authorized administrators see the actual queue', async ({ page }) => {
  await page.goto('/dashboard'); expect((await page.request.get('http://127.0.0.1:4100/admin/queues')).status()).toBe(403);
  const { emailQueue } = await import('../../backend/src/queues/emailQueue.js'); const { newRedisConnection } = await import('../../backend/src/queues/redis.js'); const { Worker } = await import('bullmq');
  const connection = newRedisConnection(); let release!: () => void; const gate = new Promise<void>((resolve)=>{release=resolve;});
  const monitorWorker = new Worker(process.env.QUEUE_NAME!,async(job)=>{ if(job.name==='board-failed')throw new Error('Controlled monitoring failure'); if(job.name==='board-active')await gate; return { simulated:true }; },{connection,concurrency:1});
  try {
  const done = await emailQueue.add('board-completed',{emailId:'monitor-completed'}); const failed = await emailQueue.add('board-failed',{emailId:'monitor-failed'},{attempts:1});
  await expect.poll(()=>done.getState()).toBe('completed'); await expect.poll(()=>failed.getState()).toBe('failed');
  const active = await emailQueue.add('board-active',{emailId:'monitor-active'}); await expect.poll(()=>active.getState()).toBe('active');
  await emailQueue.add('board-waiting',{emailId:'monitor-waiting'}); await emailQueue.add('board-delayed',{emailId:'monitor-delayed'},{delay:600000});
  const counts=await emailQueue.getJobCounts('waiting','active','completed','failed','delayed'); for(const status of ['waiting','active','completed','failed','delayed'])expect(counts[status]).toBeGreaterThan(0);
  await page.context().addCookies([{name:'outreachos_session',value:process.env.BROWSER_ADMIN_TOKEN!,url:'http://127.0.0.1:4100',httpOnly:true,sameSite:'Lax'}]); await page.reload();
  await expect(page.getByRole('heading',{name:'Nothing scheduled yet'})).toBeVisible(); await shot(page,'empty-folder');
  await expect(page.getByRole('link',{name:'Queue monitor'})).toBeVisible(); const popupPromise=page.waitForEvent('popup'); await page.getByRole('link',{name:'Queue monitor'}).click(); const popup=await popupPromise;
  await expect(popup.getByText(process.env.QUEUE_NAME!,{exact:false}).first()).toBeVisible(); await shot(popup,'queue-monitor');
  for(const status of ['Waiting','Active','Completed','Failed','Delayed'])await expect(popup.locator('body')).toContainText(new RegExp(status,'i'));
  } finally { release(); await monitorWorker.close(); connection.disconnect(); await emailQueue.close(); }
});
test('desktop/laptop/mobile layouts and modal keyboard focus remain usable', async ({ page }) => {
  await page.setViewportSize({width:1280,height:800}); await page.goto('/dashboard'); await expect(page.getByRole('heading',{name:'Scheduled emails'})).toBeVisible(); await shot(page,'scheduled-laptop');
  await openCompose(page); await fields(page); await shot(page,'compose-laptop');
  await page.getByRole('button',{name:'Back to emails'}).focus(); await page.keyboard.press('Shift+Tab'); const inDialog=await page.locator('dialog').evaluate((dialog)=>dialog.contains(document.activeElement)); expect(inDialog).toBe(true); await page.keyboard.press('Escape');
  await page.setViewportSize({width:390,height:844}); await expect(page.getByRole('button',{name:'Compose',exact:true})).toBeVisible(); expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); await shot(page,'scheduled-mobile');
});
test('401 expiry redirects to login and logout invalidates the actual session', async ({ page }) => {
  await page.goto('/dashboard'); await page.getByRole('button',{name:'Log out',exact:true}).click(); await expect(page).toHaveURL(/\/login/); expect((await page.request.get('http://127.0.0.1:4100/api/auth/me')).status()).toBe(401);
});
test('expired sessions and unavailable authentication show actionable errors', async ({ page }) => {
  await page.route('**/api/auth/me',(route)=>route.fulfill({status:503,json:{error:'Controlled backend outage'}})); await page.goto('/dashboard');
  await expect(page.getByRole('heading',{name:'Unable to connect'})).toBeVisible(); await shot(page,'backend-error'); await page.unroute('**/api/auth/me'); await page.getByRole('button',{name:'Try again',exact:true}).click(); await expect(page.getByRole('heading',{name:'Scheduled emails'})).toBeVisible();
  await db.session.updateMany({where:{userId:owner},data:{expiresAt:new Date(0)}}); await expect(page).toHaveURL(/\/login/, { timeout: 12000 });
});


test('compose reference layout, recipient editing and send-later apply/cancel', async ({ page }) => {
  await page.goto('/dashboard'); await openCompose(page);
  await expect(page.getByLabel('Sender', { exact:true })).not.toHaveValue('');
  await shot(page,'compose-reference-empty');
  const toggle=page.getByRole('button',{name:'Send later',exact:true});
  await toggle.click();
  const input=page.locator('#compose-start');
  const original=await input.inputValue();
  await input.fill('2099-12-20T10:30');
  await page.getByRole('region',{name:'Send later',exact:true}).getByRole('button',{name:'Cancel',exact:true}).click();
  await toggle.click(); await expect(input).toHaveValue(original);
  await input.fill('2099-12-20T10:30');
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await toggle.click(); await expect(input).toHaveValue('2099-12-20T10:30');
  await page.getByRole('button',{name:'Tomorrow, 10:00 AM',exact:true}).click();
  await shot(page,'compose-reference-schedule');
  await page.keyboard.press('Escape'); await expect(input).toHaveCount(0);
  await expect(page.getByRole('dialog',{name:'Compose New Email'})).toBeVisible();
  await page.locator('input[type=file][accept*="text/csv"]').setInputFiles({name:'reference.csv',mimeType:'text/csv',buffer:Buffer.from('Email\nfirst@example.test\nsecond@example.test\nthird@example.test\nfourth@example.test\nfifth@example.test\nsixth@example.test\nseventh@example.test')});
  const chips=page.getByRole('button',{name:'Edit recipients',exact:true});
  await expect(chips).toContainText('+4'); await shot(page,'compose-reference-recipients');
  await chips.click(); await expect(page.getByLabel('To',{exact:true})).toBeFocused();
  await page.getByLabel('To',{exact:true}).fill('updated@example.test');
  await page.getByLabel('Subject',{exact:true}).focus();
  await expect(chips).toContainText('updated@example.test');
  await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toHaveCount(0);
});


test('uploads, previews, removes and schedules persistent attachments', async ({ page }) => {
  await page.goto('/dashboard'); await openCompose(page); const subject=await fields(page,'Attachment browser '+randomUUID());
  const file=page.locator('#compose-attachments');
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII=','base64');
  const chooserPromise=page.waitForEvent('filechooser');
  await page.getByRole('button',{name:'Add attachments',exact:true}).click();
  const chooser=await chooserPromise;
  await chooser.setFiles({name:'proof.png',mimeType:'image/png',buffer:png});
  const preview=page.getByRole('img',{name:'proof.png',exact:true});
  await expect(preview).toBeVisible();
  await expect.poll(()=>preview.evaluate((el: HTMLImageElement)=>el.naturalWidth)).toBe(1);
  await page.getByRole('button',{name:'Remove attachment proof.png',exact:true}).click();
  await expect(preview).toHaveCount(0);
  await file.setInputFiles({name:'too-large.txt',mimeType:'text/plain',buffer:Buffer.alloc(5*1024*1024+1,97)});
  await expect(page.getByRole('alert')).toContainText('5 MB each');
  await file.setInputFiles([{name:'proof.png',mimeType:'image/png',buffer:png},{name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('Persistent attachment browser fixture')}]);
  await expect(preview).toBeVisible(); await expect(page.getByRole('link',{name:'notes.txt',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Schedule emails',exact:true})).toBeEnabled();
  await shot(page,'compose-attachments');
  await page.getByRole('button',{name:'Schedule emails',exact:true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const record=await db.email.findFirstOrThrow({where:{ownerId:owner,subject},include:{schedule:{include:{attachments:{include:{attachment:true}}}}}});
  expect(record.schedule.attachments).toHaveLength(2);
  expect(record.schedule.attachments.map(a=>a.attachment.filename).sort()).toEqual(['notes.txt','proof.png']);
  expect(record.status).toBe('scheduled');
  await page.getByRole('button',{name:subject,exact:true}).click();
  const detail=page.getByRole('dialog');
  const detailPreview=detail.getByRole('img',{name:'proof.png',exact:true});
  await expect(detailPreview).toBeVisible();
  await expect.poll(()=>detailPreview.evaluate((el: HTMLImageElement)=>el.naturalWidth)).toBe(1);
  await expect(detail.getByText(/Times shown in|Uncertain deliveries require review/)).toHaveCount(0);
  await expect(detail.getByText('Requested',{exact:true})).toBeVisible();
  await expect(detail.locator('details')).toHaveCount(0);
  const delivery=detail.getByRole('region',{name:'Delivery details'});
  expect(await delivery.evaluate(el=>el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(await detail.locator('.email-detail').evaluate(el=>el.getBoundingClientRect().top));
  await shot(page,'email-detail-attachments');
});
