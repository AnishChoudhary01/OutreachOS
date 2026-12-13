import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { createSender, listSenders, configureSenderSmtp, configureSenderLimits } from '../services/senders.js';

const router = Router();
router.use(requireAuth);
router.get('/', async (req, res, next) => {
  try { return res.json({ senders: await listSenders(req.user!.id) }); }
  catch (error) { next(error); }
});
router.post('/', async (req, res, next) => {
  try {
    const { sender, created } = await createSender(req.user!.id, req.body);
    return res.status(created ? 201 : 200).json({ sender, created });
  } catch (error) { next(error); }
});
router.put('/:id/smtp', async (req, res, next) => {
  try { return res.json({ sender: await configureSenderSmtp(req.user!.id, String(req.params.id), req.body) }); }
  catch (error) { next(error); }
});
router.patch('/:id/limits', async (req, res, next) => {
  try { return res.json({ sender: await configureSenderLimits(req.user!.id, String(req.params.id), req.body) }); }
  catch (error) { next(error); }
});
export { router as senderRouter };
