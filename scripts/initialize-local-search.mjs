import { applicationEnvironment } from './application-target.mjs';
const config = applicationEnvironment();
if (config.ELASTICSEARCH_INDEX !== 'outreachos-emails-v2') throw new Error('Versioned application index configuration is required');
const target = new URL(config.ELASTICSEARCH_URL || 'http://localhost:9200');
if (!['localhost','127.0.0.1'].includes(target.hostname) || target.port !== '9200') throw new Error('Refusing nonlocal search initialization');
Object.assign(process.env, config);
const { ensureEmailIndex, elastic } = await import('../apps/backend/src/services/search.ts');
try {
  const before = await elastic.cat.indices({format:'json',h:['index']});
  await ensureEmailIndex();
  // The assignment's local cluster has one node. Zero replicas avoids permanent yellow status.
  await elastic.indices.putSettings({index:config.ELASTICSEARCH_INDEX,settings:{number_of_replicas:0}});
  const mapping = await elastic.indices.getMapping({index:config.ELASTICSEARCH_INDEX});
  const fields = mapping[config.ELASTICSEARCH_INDEX].mappings.properties;
  const required = { emailId:'keyword',ownerId:'keyword',senderId:'keyword',recipientEmail:'text',subject:'text',body:'text',senderEmail:'text',senderName:'text',status:'keyword',scheduledTime:'date',nextAttemptAt:'date',effectiveExecutionTime:'date',sentTime:'date' };
  if (mapping[config.ELASTICSEARCH_INDEX].mappings.dynamic !== 'strict' || Object.entries(required).some(([name,type])=>fields?.[name]?.type!==type)) throw new Error('Application search mapping does not match expected v2 schema');
  const after = await elastic.cat.indices({format:'json',h:['index']});
  if (before.some((row)=>!after.some((current)=>current.index===row.index))) throw new Error('Existing search index inventory changed unexpectedly');
  const health=await elastic.cluster.health({index:config.ELASTICSEARCH_INDEX,wait_for_status:'green',timeout:'10s'});
  console.log(JSON.stringify({index:config.ELASTICSEARCH_INDEX,mapping:'strict v2 verified',health:health.status,documents:(await elastic.count({index:config.ELASTICSEARCH_INDEX})).count,preservedIndexes:before.map((row)=>row.index)}));
} finally { await elastic.close(); }
