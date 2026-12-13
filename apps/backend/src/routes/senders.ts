import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { createSender, listSenders } from '../services/senders.js';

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
export { router as senderRouter };
