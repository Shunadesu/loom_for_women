import { Router } from 'express';
import {
  listUsers,
  listUsersSummary,
  getUserStats,
  getUser,
  deleteUser,
  getStats,
  updateConfig,
} from '../controllers/adminController.js';
import { uploadHero, uploadLogo } from '../middleware/upload.js';
import {
  uploadLogo as uploadLogoHandler,
  deleteLogo as deleteLogoHandler,
} from '../controllers/brandController.js';
import {
  listAllHeroes,
  createHero,
  updateHero,
  deleteHero,
  reorderHeroes,
} from '../controllers/heroController.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import {
  getVisitStats,
  listRecentVisits,
} from '../controllers/adminVisitController.js';
import {
  getUserActivity,
  getUserActivityUsers,
} from '../controllers/adminUserActivityController.js';

const router = Router();

router.use(requireAuth, requireAdmin);

router.get('/users', listUsers);
router.get('/users/summary', listUsersSummary);
// LƯU Ý: phải đặt TRƯỚC '/users/:id' — nếu không, Express sẽ hiểu "stats"
// là một ObjectId và route này không bao giờ được gọi.
router.get('/users/stats', getUserStats);
// Thống kê hành trình người dùng (đăng ký / đăng nhập lại / quay lại trang học)
// + drill-down danh sách chi tiết. CŨNG phải đặt TRƯỚC '/users/:id'.
router.get('/users/activity', getUserActivity);
router.get('/users/activity/users', getUserActivityUsers);
router.get('/users/:id', getUser);
router.delete('/users/:id', deleteUser);

router.get('/stats', getStats);

// Thống kê lượt truy cập
router.get('/visits/stats', getVisitStats);
router.get('/visits/recent', listRecentVisits);

router.put('/config', updateConfig);

// Logo thương hiệu — upload / xoá
router.put('/config/logo', uploadLogo.single('logo'), uploadLogoHandler);
router.delete('/config/logo', deleteLogoHandler);

// Hero banners — CRUD
router.get('/heroes', listAllHeroes);
router.post('/heroes', uploadHero.single('image'), createHero);
router.put('/heroes/:id', uploadHero.single('image'), updateHero);
router.delete('/heroes/:id', deleteHero);
router.post('/heroes/reorder', reorderHeroes);

export default router;