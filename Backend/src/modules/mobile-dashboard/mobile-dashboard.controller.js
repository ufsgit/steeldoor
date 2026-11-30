import { mobileDashboardService } from './mobile-dashboard.service.js';
import { resolveAuthUserContext } from '../../utils/authUser.util.js';

export class MobileDashboardController {
  /**
   * GET /api/mobile-dashboard or GET /api/mobile-dashboard/metrics
   * Supported query params:
   *  - period: 'all' | 'this_month' | 'last_30_days'
   *  - districtId: number
   *  - dateFrom: 'YYYY-MM-DD'
   *  - dateTo: 'YYYY-MM-DD'
   */
  async getMetrics(req, res, next) {
    try {
      const { period, districtId, assignedHeadDistrictId, dateFrom, dateTo } = req.query;
      const { user, roleId, loginId } = resolveAuthUserContext(req);

      const resolvedDistrictId = roleId === 3
        ? null
        : (assignedHeadDistrictId || districtId || user.assignedHeadDistrictId || user.districtId || null);

      const data = await mobileDashboardService.getMetrics({
        period: period || 'this_month',
        roleId,
        loginId,
        districtId: resolvedDistrictId,
        dateFrom,
        dateTo
      });

      return res.status(200).json({
        success: true,
        data
      });
    } catch (err) {
      next(err);
    }
  }
}

export const mobileDashboardController = new MobileDashboardController();
