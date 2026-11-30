import { bookingsService } from './bookings.service.js';
import { normalizeRelativeUploadPath } from '../../utils/fileUrl.util.js';

/**
 * Normalize booking document paths/URLs strictly (no backend disk writes or base64 uploads).
 */
function processIncomingDocuments(rawDocs) {
  const processed = [];
  if (!rawDocs) return processed;

  let list = rawDocs;
  if (typeof rawDocs === 'string') {
    try {
      const parsed = JSON.parse(rawDocs);
      list = Array.isArray(parsed) ? parsed : [rawDocs];
    } catch {
      list = [rawDocs];
    }
  } else if (!Array.isArray(rawDocs)) {
    list = [rawDocs];
  }

  for (const item of list) {
    if (typeof item !== 'string' || !item.trim()) continue;
    const trimmed = item.trim();

    if (trimmed.startsWith('data:')) {
      const err = new Error(
        'Direct base64 document uploads to backend are disabled. Upload directly to Cloudflare R2 via POST /api/uploads/presign and submit file paths.'
      );
      err.status = 400;
      throw err;
    }

    const normalized = normalizeRelativeUploadPath(trimmed);
    if (normalized && !processed.includes(normalized)) {
      processed.push(normalized);
    }
  }

  return processed;
}

export class BookingsController {
  /**
   * GET /api/bookings?page=1&limit=15
   * Takes roleId and loginId directly from the authenticated JWT token (req.user):
   * - Role 1 (Company) & Role 2 (Coordinator): list all clients
   * - Role 3 (Branch Head): display client details by district_id
   * - Role 4 (Dealer) & Role 5 (Customer): take list by login_id
   */
  async getAll(req, res, next) {
    try {
      const { page, limit, statusId, isFollowUp, search, dateFrom, dateTo, filterRole, role } = req.query;

      // Extract credentials strictly from verified JWT token
      const user = req.user || {};
      const roleId = user.roleId ?? user.dbRoleId ?? user.role_id ?? (
        user.role === 'admin' || user.role === 'company' ? 1 :
        user.role === 'coordinator' ? 2 :
        user.role === 'branch_head' ? 3 :
        user.role === 'dealer' || user.role === 'client' ? 4 :
        user.role === 'customer' || user.role === 'user' ? 5 : null
      );
      const loginId = user.id ?? user.userId ?? user.login_id ?? null;
      const districtId = Number(roleId) === 3
        ? (user.districtId ?? user.district_id ?? null)
        : (req.query.districtId ?? req.query.district_id ?? user.districtId ?? null);

      const targetFilterRole = filterRole ?? role ?? null;

      const result = await bookingsService.getBookings({
        page,
        limit,
        roleId,
        loginId,
        districtId,
        statusId,
        search,
        dateFrom,
        dateTo,
        filterRole: targetFilterRole,
        isFollowUp,
        req
      });
      return res.json(result);
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/bookings
   */
  async create(req, res, next) {
    try {
      const name = req.body.name || req.body.clientName;
      const mobile = req.body.mobile || req.body.contactPhone;
      const address = req.body.address || req.body.streetAddress;
      if (!name || !mobile || !address) {
        return res.status(400).json({ error: 'name, mobile, and address are required fields.' });
      }

      const user = req.user || {};
      const roleId = Number(user.roleId ?? user.dbRoleId ?? req.body.loginRoleId ?? req.body.login_role_id ?? null);
      const isBranchHead = roleId === 3;

      const rawDocs = req.body.documents ?? req.body.doorDetails?.documents ?? req.body.doorDetails?.images ?? [];
      const savedDocs = processIncomingDocuments(rawDocs);

      const bookingData = {
        ...req.body,
        name,
        mobile,
        address,
        notes: req.body.notes ?? req.body.doorDetails?.notes ?? null,
        mapLink: req.body.mapLink ?? req.body.map_link ?? req.body.locationUrl ?? req.body.location_url ?? null,
        documents: savedDocs,
        loginRoleId: roleId || null,
        loginId: user.id ?? req.body.loginId ?? req.body.login_id ?? null,
        loginName: user.name ?? req.body.loginName ?? req.body.login_name ?? null,
        // 1. Every authenticated user has state in their token (frontend does not send them)
        stateId: user.stateId ?? req.body.stateId ?? 1,
        stateName: user.stateName ?? req.body.stateName ?? null,

        // 2. Role 3 (Branch Head) has district in token; other roles specify district in booking form
        districtId: isBranchHead ? user.districtId : (req.body.districtId ?? null),
        districtName: isBranchHead ? user.districtName : (req.body.districtName ?? null)
      };

      const newBooking = await bookingsService.createBooking(bookingData, req);
      return res.status(201).json(newBooking);
    } catch (err) {
      next(err);
    }
  }

  /**
   * PUT /api/bookings/:id
   */
  async update(req, res, next) {
    try {
      const { id } = req.params;
      const user = req.user || {};
      const roleId = Number(user.roleId ?? user.dbRoleId ?? req.body.loginRoleId ?? req.body.login_role_id ?? null);

      const rawDocs = req.body.documents ?? req.body.doorDetails?.documents ?? req.body.doorDetails?.images;
      const savedDocs = rawDocs !== undefined ? processIncomingDocuments(rawDocs) : undefined;

      const updateData = {
        ...req.body,
        name: req.body.name ?? req.body.clientName,
        mobile: req.body.mobile ?? req.body.contactPhone,
        address: req.body.address ?? req.body.streetAddress,
        notes: req.body.notes ?? req.body.doorDetails?.notes,
        mapLink: req.body.mapLink !== undefined ? req.body.mapLink : (req.body.map_link !== undefined ? req.body.map_link : (req.body.locationUrl !== undefined ? req.body.locationUrl : req.body.location_url)),
        documents: savedDocs,
        loginRoleId: roleId || null,
        loginId: user.id ?? req.body.loginId ?? req.body.login_id ?? null,
        loginName: user.name ?? req.body.loginName ?? req.body.login_name ?? null
      };
      const updatedBooking = await bookingsService.updateBooking(id, updateData, req);
      
      if (!updatedBooking) {
        return res.status(404).json({ error: 'Booking not found or has been deleted.' });
      }

      return res.json(updatedBooking);
    } catch (err) {
      next(err);
    }
  }

  /**
   * DELETE /api/bookings/:id
   */
  async delete(req, res, next) {
    try {
      const { id } = req.params;
      const user = req.user || {};
      const actionById = user.id ?? req.body?.actionById ?? req.body?.action_by_id ?? null;
      const actionByName = user.name ?? req.body?.actionByName ?? req.body?.action_by_name ?? 'Admin';
      const actionByRoleId = user.role_id ?? user.roleId ?? req.body?.actionByRoleId ?? req.body?.action_by_role_id ?? 1;

      const success = await bookingsService.deleteBooking(id, {
        actionById,
        actionByName,
        actionByRoleId
      });

      if (!success) {
        return res.status(404).json({ error: 'Booking not found or already deleted.' });
      }

      return res.json({
        message: 'Booking deleted successfully.',
        id: parseInt(id, 10)
      });
    } catch (err) {
      next(err);
    }
  }
}

export const bookingsController = new BookingsController();


