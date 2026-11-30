import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser, isPlatformServer } from '@angular/common';
import { HttpBackend, HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { REQUEST } from '@angular/core';
import { forkJoin, Observable, of, throwError } from 'rxjs';
import { map, catchError, switchMap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { filterBookingsForUser, matchesDistrict } from './role-utils';
import {
  AreaHierarchyResponse,
  AreaItem,
  Booking,
  BookingFilters,
  BookingHistoryEntry,
  BranchHead,
  Client,
  CreateBookingPayload,
  District,
  PaginatedAreasResponse,
  ReassignBookingPayload,
  ServiceItem,
  SiteContent,
  State,
  StatusOption,
  StatusUpdatePayload,
  TestimonialItem
} from './models';

@Injectable({
  providedIn: 'root'
})
export class DataService {
  private http = inject(HttpClient);
  private rawHttp = new HttpClient(inject(HttpBackend));
  private auth = inject(AuthService);
  private platformId = inject(PLATFORM_ID);
  private request = inject(REQUEST, { optional: true });

  private getBaseUrl(): string {
    if (isPlatformServer(this.platformId)) {
      if (this.request) {
        if ('url' in this.request && typeof this.request.url === 'string' && this.request.url.startsWith('http')) {
          try {
            return new URL(this.request.url).origin;
          } catch {}
        }
        const reqAny = this.request as any;
        const host = reqAny.headers?.get?.('host') || reqAny.headers?.host || 'localhost:4000';
        const protocol = reqAny.protocol || 'http';
        return `${protocol}://${host}`;
      }
      return 'http://localhost:4000';
    }
    return '';
  }

  private url(endpoint: string): string {
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    if (isPlatformBrowser(this.platformId) && environment.apiUrl) {
      const baseApi = environment.apiUrl.replace(/\/$/, '');
      if (cleanEndpoint.startsWith('/api')) {
        return `${baseApi}${cleanEndpoint.slice(4)}`;
      }
      return `${baseApi}${cleanEndpoint}`;
    }
    const base = this.getBaseUrl();
    return `${base}${cleanEndpoint}`;
  }

  // ---------------- Areas & Location Hierarchy ----------------

  getAreaHierarchy(districtId?: number | string): Observable<AreaHierarchyResponse | null> {
    if (isPlatformServer(this.platformId)) {
      return of(null);
    }
    const params = districtId ? new HttpParams().set('districtId', String(districtId)) : undefined;
    return this.http.get<{ success: boolean; data: AreaHierarchyResponse }>(this.url('/api/areas/hierarchy'), { params }).pipe(
      map(res => res?.data || null),
      catchError(() => of(null))
    );
  }

  getStates(): Observable<State[]> {
    if (isPlatformServer(this.platformId)) {
      return of([]);
    }
    return this.http.get<{ success: boolean; data: State[] }>(this.url('/api/areas/states')).pipe(
      map(res => res?.data || []),
      catchError(() => of([]))
    );
  }

  getDistrictsByState(stateId?: number | string): Observable<District[]> {
    if (isPlatformServer(this.platformId)) {
      return of([]);
    }
    const params = stateId ? new HttpParams().set('stateId', String(stateId)) : undefined;
    return this.http.get<{ success: boolean; data: any[] }>(this.url('/api/areas/districts'), { params }).pipe(
      map(res => (res?.data || []).map(d => ({
        id: String(d.id),
        name: d.name,
        code: d.code,
        stateId: d.state_id,
        areas: []
      }))),
      catchError(() => of([]))
    );
  }

  getAreasByDistrict(districtId: number | string, search?: string): Observable<AreaItem[]> {
    if (isPlatformServer(this.platformId)) {
      return of([]);
    }
    let params = new HttpParams().set('districtId', String(districtId));
    if (search && search.trim()) {
      params = params.set('search', search.trim());
    }
    return this.http.get<{ success: boolean; data: AreaItem[] }>(this.url('/api/areas'), { params }).pipe(
      map(res => res?.data || []),
      catchError(() => of([]))
    );
  }

  getAreasWithAssignmentStatus(
    districtIdOrIds?: number | string | Array<number | string> | null,
    search?: string,
    userId?: number | string | null
  ): Observable<AreaItem[]> {
    const opts: {
      districtId?: number | string | null;
      districtIds?: Array<number | string> | string | null;
      search?: string;
      userId?: number | string | null;
      page?: number;
      limit?: number;
    } = {
      search,
      userId,
      page: 1,
      limit: 100000
    };
    if (Array.isArray(districtIdOrIds)) {
      opts.districtIds = districtIdOrIds;
    } else {
      opts.districtId = districtIdOrIds ?? null;
    }
    return this.getPaginatedAreasWithAssignmentStatus(opts).pipe(map(res => res.data));
  }

  getPaginatedAreasWithAssignmentStatus(options: {
    districtId?: number | string | null;
    districtIds?: Array<number | string> | string | null;
    search?: string;
    userId?: number | string | null;
    page?: number;
    limit?: number;
  }): Observable<PaginatedAreasResponse> {
    if (isPlatformServer(this.platformId)) {
      return of({ data: [], pagination: { total: 0, page: 1, limit: options.limit || 20, totalPages: 1 } });
    }
    const page = Math.max(1, Number(options.page) || 1);
    const limit = Math.max(1, Number(options.limit) || 20);
    let params = new HttpParams()
      .set('page', String(page))
      .set('limit', String(limit));

    if (options.districtIds !== undefined && options.districtIds !== null) {
      const csv = Array.isArray(options.districtIds)
        ? options.districtIds.map(d => Number(d)).filter(d => !isNaN(d) && d > 0).join(',')
        : String(options.districtIds).trim();
      if (csv) {
        params = params.set('districtIds', csv);
      }
    } else if (options.districtId !== undefined && options.districtId !== null && options.districtId !== '' && Number(options.districtId) > 0) {
      params = params.set('districtIds', String(options.districtId));
    }
    if (options.search && options.search.trim()) {
      params = params.set('search', options.search.trim());
    }
    if (options.userId !== undefined && options.userId !== null && options.userId !== '') {
      params = params.set('userId', String(options.userId));
    }

    return this.http.get<{ success: boolean; data: AreaItem[]; pagination?: any }>(
      this.url('/api/areas/assignment-status'),
      { params }
    ).pipe(
      map(res => {
        const rows = res?.data || [];
        const p = res?.pagination;
        return {
          data: rows,
          pagination: {
            total: Number(p?.total ?? rows.length),
            page: Number(p?.page ?? page),
            limit: Number(p?.limit ?? limit),
            totalPages: Number(p?.totalPages ?? Math.max(1, Math.ceil((Number(p?.total ?? rows.length)) / limit)))
          }
        };
      }),
      catchError(() => of({
        data: [],
        pagination: { total: 0, page, limit, totalPages: 1 }
      }))
    );
  }

  createAreaItem(data: { districtId: number | string; name: string; pincode?: string }): Observable<AreaItem> {
    return this.http.post<{ success: boolean; data: AreaItem }>(this.url('/api/areas'), data).pipe(
      map(res => res.data)
    );
  }

  updateAreaItem(id: number | string, data: { name: string; pincode?: string; districtId?: number | string }): Observable<AreaItem> {
    return this.http.put<{ success: boolean; data: AreaItem }>(this.url(`/api/areas/${id}`), data).pipe(
      map(res => res.data)
    );
  }

  deleteAreaItem(id: number | string): Observable<any> {
    return this.http.delete(this.url(`/api/areas/${id}`));
  }

  // ---------------- Districts & Areas (sp_get_dropdown_data) ----------------

  getDropdownDistricts(stateId?: number | string, search?: string, limit?: number, page?: number): Observable<District[]> {
    if (isPlatformServer(this.platformId)) {
      return of([]);
    }
    let params = new HttpParams();
    if (stateId) params = params.set('stateId', String(stateId));
    if (limit !== undefined && limit !== null) {
      params = params.set('limit', String(limit));
    }
    if (page !== undefined && page !== null) {
      params = params.set('page', String(page));
    }
    if (search && search.trim()) params = params.set('search', search.trim());

    return this.http.get<any>(this.url('/api/dropdowns/districts'), { params }).pipe(
      map(res => {
        if (Array.isArray(res)) return res;
        return res?.data || [];
      }),
      catchError(() => of([]))
    );
  }

  getDropdownAreas(districtId: number | string, search?: string, limit?: number, page?: number): Observable<AreaItem[]> {
    return this.getAreasByDistrict(districtId, search);
  }

  getDistricts(): Observable<District[]> {
    if (isPlatformServer(this.platformId)) {
      return of([]);
    }
    return this.http.get<District[]>(this.url('/api/districts')).pipe(
      catchError(() => of([]))
    );
  }

  getDropdownData(type: 'district' | 'area', parentId?: number | string, search?: string): Observable<Array<{ id: number; name: string }>> {
    if (isPlatformServer(this.platformId)) {
      return of([]);
    }
    let params = new HttpParams().set('type', type);
    if (parentId) params = params.set('parentId', String(parentId));
    if (search && search.trim()) params = params.set('search', search.trim());

    return this.http.get<{ data: Array<{ id: number; name: string }> }>(this.url('/api/dropdowns'), { params }).pipe(
      map(res => res?.data || []),
      catchError(() => of([]))
    );
  }

  addArea(districtId: string, area: string): Observable<District> {
    return this.http.post<District>(this.url(`/api/districts/${districtId}/areas`), { area });
  }

  updateArea(districtId: string, oldName: string, newName: string): Observable<District> {
    return this.http.put<District>(this.url(`/api/districts/${districtId}/areas`), { oldName, newName });
  }

  deleteArea(districtId: string, areaName: string): Observable<District> {
    return this.http.delete<District>(this.url(`/api/districts/${districtId}/areas/${encodeURIComponent(areaName)}`));
  }

  // ---------------- Uploads (Direct to Cloudflare R2) ----------------

  presignUploads(
    files: File[],
    folder: 'uploads' | 'uploads/brochures' = 'uploads',
    extra?: { title?: string }
  ): Observable<{
    success: boolean;
    items: Array<{
      uploadUrl: string;
      key: string;
      filePath: string;
      publicUrl: string;
      fileName: string;
      originalName: string;
      contentType: string;
      fileSize?: number | null;
      expiresIn: number;
    }>;
  }> {
    const payload: any = {
      folder,
      files: files.map(f => ({
        fileName: f.name,
        contentType: f.type || 'application/octet-stream',
        fileSize: f.size
      }))
    };
    if (extra?.title) {
      payload.title = extra.title;
    }
    return this.http.post<any>(this.url('/api/uploads/presign'), payload);
  }

  uploadFileDirectToR2<T extends { uploadUrl: string; contentType?: string }>(
    file: File,
    presigned: T
  ): Observable<T> {
    const headers = new HttpHeaders({
      'Content-Type': presigned.contentType || file.type || 'application/octet-stream'
    });
    return this.rawHttp.put(presigned.uploadUrl, file, { headers, responseType: 'text' }).pipe(
      map(() => presigned),
      catchError((err) => {
        const message =
          err?.status === 0
            ? 'Cloudflare R2 upload failed or was blocked by CORS. Upload aborted.'
            : `Cloudflare R2 upload failed (${err?.status || 'error'}). Upload aborted.`;
        return throwError(() => ({
          error: { error: message },
          message,
          status: err?.status || 500,
          originalError: err
        }));
      })
    );
  }

  uploadSingle(file: File): Observable<{ url: string; filePath?: string; filename: string }> {
    return this.uploadMultiple([file]).pipe(
      map(res => ({
        url: res.urls?.[0] || res.files?.[0]?.filePath || res.files?.[0]?.url || '',
        filePath: res.files?.[0]?.filePath,
        filename: res.files?.[0]?.filename || file.name
      }))
    );
  }

  uploadMultiple(
    files: File[],
    bookingId?: string | number
  ): Observable<{ count: number; files: Array<{ url: string; filePath?: string; publicUrl?: string; filename: string }>; urls: string[]; documents?: string[] }> {
    if (!files || files.length === 0) {
      return of({ count: 0, files: [], urls: [] });
    }

    return this.presignUploads(files, 'uploads').pipe(
      switchMap((presignRes) => {
        const items = presignRes?.items || [];
        if (items.length !== files.length) {
          return throwError(() => ({ error: { error: 'Failed to prepare Cloudflare R2 upload URLs.' } }));
        }
        return forkJoin(items.map((item, idx) => this.uploadFileDirectToR2(files[idx], item)));
      }),
      switchMap((uploadedItems) => {
        const uploadedList = uploadedItems.map(item => ({
          url: item.publicUrl || item.filePath,
          filePath: item.filePath,
          publicUrl: item.publicUrl,
          filename: item.fileName
        }));

        if (bookingId) {
          return this.http.post<{
            count: number;
            files: Array<{ url: string; filePath?: string; publicUrl?: string; filename: string }>;
            urls: string[];
            documents?: string[];
          }>(this.url('/api/uploads/attach'), {
            bookingId,
            paths: uploadedItems.map(i => i.filePath)
          });
        }

        return of({
          count: uploadedList.length,
          files: uploadedList,
          urls: uploadedList.map(i => i.filePath)
        });
      })
    );
  }

  uploadDocuments(
    files: File[],
    bookingId?: string | number
  ): Observable<{ count: number; files: Array<{ url: string; filePath?: string; filename: string }>; urls: string[]; documents?: string[] }> {
    return this.uploadMultiple(files, bookingId);
  }

  // ---------------- Branch Heads ----------------

  getBranchHeadsForStatusUpdate(search?: string, page = 1, limit = 20): Observable<Array<{
    branch_head_id: number;
    branch_head_name: string;
    district_id: number;
    district_name: string;
    area_id: number;
    area_name: string;
    area_pincode?: string;
    display_label?: string;
  }>> {
    if (isPlatformServer(this.platformId)) {
      return of([]);
    }
    let params = new HttpParams()
      .set('page', String(page))
      .set('limit', String(limit));
    if (search && search.trim()) {
      params = params.set('search', search.trim());
    }
    return this.http.get<{ success: boolean; data: any[] }>(this.url('/api/users/get_branch_heads_for_status_update'), { params }).pipe(
      map(res => res?.data || []),
      catchError(() => of([]))
    );
  }

  getBranchHeads(): Observable<BranchHead[]> {
    if (isPlatformServer(this.platformId)) {
      return of([]);
    }
    return this.http.get<{ success?: boolean; data?: any[] }>(this.url('/api/users?role=branch_head&limit=100')).pipe(
      map(res => {
        const users = Array.isArray(res) ? res : (res?.data || []);
        return users.map((u: any) => ({
          id: String(u.id),
          name: u.name,
          email: u.email || '',
          phone: u.phone || '',
          districtId: u.districtId != null ? String(u.districtId) : (u.district_id != null ? String(u.district_id) : ''),
          districtName: u.districtName || u.district_name || '',
          active: u.isActive !== undefined ? !!u.isActive : (u.is_active !== undefined ? !!u.is_active : true)
        } as BranchHead));
      }),
      catchError(() => of([]))
    );
  }

  getBranchHeadById(id: string): Observable<BranchHead> {
    if (isPlatformServer(this.platformId)) {
      return of({} as BranchHead);
    }
    return this.http.get<BranchHead>(this.url(`/api/branch-heads/${id}`));
  }

  createBranchHead(data: Partial<BranchHead>): Observable<BranchHead> {
    return this.http.post<BranchHead>(this.url('/api/branch-heads'), data);
  }

  updateBranchHead(id: string, data: Partial<BranchHead>): Observable<BranchHead> {
    return this.http.put<BranchHead>(this.url(`/api/branch-heads/${id}`), data);
  }

  toggleBranchHead(id: string, active: boolean): Observable<BranchHead> {
    return this.toggleBranchHeadActive(id, active);
  }

  toggleBranchHeadActive(id: string, active: boolean): Observable<BranchHead> {
    return this.http.patch<BranchHead>(this.url(`/api/branch-heads/${id}/toggle`), { active });
  }

  // ---------------- Clients ----------------

  getClients(): Observable<Client[]> {
    const currentUser = this.auth.currentUser();
    const roleId = Number(currentUser?.roleId ?? currentUser?.dbRoleId);
    const isRole1or2 = roleId === 1 || roleId === 2 || currentUser?.role === 'admin' || currentUser?.role === 'coordinator';
    const isRole3 = roleId === 3 || currentUser?.role === 'branch_head';

    const filterClients = (clients: Client[]): Client[] => {
      if (isRole1or2) return clients;
      if (isRole3) {
        return clients.filter(c => matchesDistrict(c.districtId, undefined, currentUser?.districtId, currentUser?.districtName));
      }
      const targetId = String(currentUser?.clientId || currentUser?.id);
      return clients.filter(c => String(c.id) === targetId);
    };

    if (isPlatformServer(this.platformId)) {
      return of([]);
    }
    return this.http.get<Client[]>(this.url('/api/clients')).pipe(
      map(clients => filterClients(Array.isArray(clients) ? clients : [])),
      catchError(() => of([]))
    );
  }

  getClientById(id: string): Observable<Client> {
    if (isPlatformServer(this.platformId)) {
      return of({} as Client);
    }
    return this.http.get<Client>(this.url(`/api/clients/${id}`));
  }

  createClient(data: Partial<Client>, credentials?: { username: string; password: string }): Observable<Client> {
    return this.http.post<Client>(this.url('/api/clients'), { ...data, credentials });
  }

  updateClient(id: string, data: Partial<Client>): Observable<Client> {
    return this.http.put<Client>(this.url(`/api/clients/${id}`), data);
  }

  setClientCredentials(id: string, credentials: { username: string; password: string }): Observable<{ success: boolean }> {
    return this.http.post<{ success: boolean }>(this.url(`/api/clients/${id}/credentials`), credentials);
  }

  // ---------------- Bookings ----------------

  getBookings(filter?: BookingFilters): Observable<Booking[]> {
    return this.getBookingsWithPagination(filter).pipe(map(r => r.data));
  }

  getBookingsWithPagination(filter?: BookingFilters): Observable<{ data: Booking[]; pagination: { total: number; page: number; limit: number; totalPages: number } }> {
    const currentUser = this.auth.currentUser();

    if (isPlatformServer(this.platformId)) {
      return of({ data: [], pagination: { total: 0, page: 1, limit: 10, totalPages: 1 } });
    }

    const pageNum = filter?.page ? Number(filter.page) : 1;
    const limitNum = filter?.limit ? Number(filter.limit) : 10;

    let params = new HttpParams()
      .set('page', String(pageNum))
      .set('limit', String(limitNum));

    if (filter) {
      if (filter.statusId != null && filter.statusId !== '') {
        params = params.set('statusId', String(filter.statusId));
      }
      if (filter.districtId) params = params.set('districtId', filter.districtId);
      if (filter.branchHeadId) params = params.set('branchHeadId', filter.branchHeadId);
      if (filter.clientId) params = params.set('clientId', filter.clientId);
      if (filter.clientType) params = params.set('clientType', filter.clientType);
      if (filter.search) params = params.set('search', filter.search);
      if ((filter as any).dateFrom) params = params.set('dateFrom', (filter as any).dateFrom);
      if ((filter as any).dateTo) params = params.set('dateTo', (filter as any).dateTo);
      if ((filter as any).filterRole) params = params.set('filterRole', String((filter as any).filterRole));
      if ((filter as any).isFollowUp != null) params = params.set('isFollowUp', String((filter as any).isFollowUp));
    }

    return this.http.get<any>(this.url('/api/bookings'), { params }).pipe(
      map(res => {
        const rawList: any[] = Array.isArray(res) ? res : (res?.data || []);
        const pagination = res?.pagination || {
          total: rawList.length,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.ceil(rawList.length / limitNum) || 1
        };
        const normalized = rawList.map(b => this.normalizeBooking(b));
        const filtered = normalized;
        return {
          data: filtered,
          pagination: {
            ...pagination,
            total: pagination.total || filtered.length
          }
        };
      }),
      catchError(() => of({ data: [], pagination: { total: 0, page: 1, limit: 10, totalPages: 1 } }))
    );
  }

  private normalizeBooking(b: any): Booking {
    let docs: string[] = [];
    if (b.documents) {
      if (Array.isArray(b.documents)) docs = b.documents;
      else if (typeof b.documents === 'string') {
        try { docs = JSON.parse(b.documents); } catch { docs = [b.documents]; }
      } else { docs = [b.documents]; }
    }

    const clientName = b.clientName || b.name || 'Client';
    const contactPhone = b.contactPhone || b.mobile || '';
    const districtName = b.districtName || 'Ernakulam';
    const areaName = b.areaName || b.area || '';
    const statusCode = b.statusCode || b.status_code || b.status || 'New';
    const statusLabel = b.statusLabel || b.status_label || statusCode;

    return {
      id: String(b.id || `BK-${Date.now()}`),
      clientId: b.clientId ? String(b.clientId) : (b.loginId ? String(b.loginId) : String(b.id)),
      clientName,
      name: b.name || clientName,
      clientType: b.clientType || 'customer',
      contactPhone,
      mobile: b.mobile || contactPhone,
      contactEmail: b.contactEmail || `${clientName.toLowerCase().replace(/\s+/g, '')}@example.com`,
      districtId: b.districtId != null ? String(b.districtId) : '1',
      districtName,
      area: areaName,
      areaName,
      address: b.address || '',
      notes: b.notes || '',
      mapLink: b.mapLink || b.map_link || b.locationUrl || b.location_url || null,
      map_link: b.map_link || b.mapLink || null,
      locationUrl: b.locationUrl || b.mapLink || null,
      location_url: b.location_url || b.map_link || null,
      staffNotes: b.staffNotes || b.staff_notes || '',
      pincode: b.pincode || '',
      documents: docs,
      statusId: b.statusId != null ? Number(b.statusId) : (b.status_id != null ? Number(b.status_id) : 1),
      statusCode,
      statusLabel,
      statusColorCode: b.statusColorCode || b.status_color_code || '#3b82f6',
      statusIsFollowup: b.statusIsFollowup != null ? Number(b.statusIsFollowup) : (b.status_is_followup != null ? Number(b.status_is_followup) : (b.isFollowUp != null ? Number(b.isFollowUp) : (b.is_followup != null ? Number(b.is_followup) : 0))),
      isFollowUp: b.isFollowUp != null ? Number(b.isFollowUp) : (b.statusIsFollowup != null ? Number(b.statusIsFollowup) : (b.status_is_followup != null ? Number(b.status_is_followup) : (b.is_followup != null ? Number(b.is_followup) : 0))),
      status: (statusCode as any) || 'New',
      branchHeadName: b.branchHeadName || b.branch_head_name || null,
      branchHeadId: b.branchHeadId != null ? String(b.branchHeadId) : undefined,
      scheduledDate: b.scheduledDate || b.scheduleDate || b.scheduled_date || b.schedule_date || undefined,
      loginRoleId: b.loginRoleId != null ? Number(b.loginRoleId) : undefined,
      loginId: b.loginId != null ? b.loginId : undefined,
      loginName: b.loginName || undefined,
      createdBy: b.createdBy != null ? b.createdBy : b.created_by,
      createdByName: b.createdByName || b.created_by_name,
      doorDetails: b.doorDetails || {
        doorType: 'Standard Steel Door Installation',
        quantity: 1,
        notes: b.notes || '',
      staffNotes: b.staffNotes || b.staff_notes || '',
        documents: docs,
        images: docs
      },
      createdAt: b.createdAt || b.created_at || new Date().toISOString(),
      updatedAt: b.updatedAt || b.updated_at || new Date().toISOString(),
      history: b.history || []
    };
  }

  // ---------------- Status Options (GET /api/status) ----------------

  getStatusOptions(): Observable<StatusOption[]> {
    if (isPlatformServer(this.platformId)) {
      return of([]);
    }
    return this.http.get<any>(this.url('/api/status')).pipe(
      map(res => {
        if (Array.isArray(res)) return res;
        return res?.data || [];
      }),
      catchError(() => of([]))
    );
  }

  getBookingById(id: string): Observable<Booking> {
    if (isPlatformServer(this.platformId)) {
      return of({} as Booking);
    }
    return this.http.get<Booking>(this.url(`/api/bookings/${id}`)).pipe(
      catchError(() => of({} as Booking))
    );
  }

  createBooking(payload: CreateBookingPayload): Observable<Booking> {
    return this.http.post<Booking>(this.url('/api/bookings'), payload);
  }

  createPublicBooking(payload: CreateBookingPayload): Observable<Booking> {
    return this.http.post<Booking>(this.url('/api/bookings'), payload, {
      headers: { 'X-Skip-Auth': 'true' }
    });
  }

  deleteBooking(id: string | number, payload?: { actionById?: number | string | null; actionByName?: string | null; actionByRoleId?: number | null }): Observable<any> {
    const user = this.auth.currentUser();
    const body = {
      actionById: payload?.actionById ?? (user?.id ? Number(user.id) : null),
      actionByName: payload?.actionByName ?? user?.name ?? 'Admin',
      actionByRoleId: payload?.actionByRoleId ?? Number(user?.roleId ?? user?.dbRoleId ?? (user as any)?.role_id ?? 1)
    };
    return this.http.delete(this.url(`/api/bookings/${id}`), { body });
  }

  updateBooking(id: string | number, data: Partial<Booking>): Observable<Booking> {
    return this.http.put<Booking>(this.url(`/api/bookings/${id}`), data);
  }

  updateBookingStatus(id: string, payload: StatusUpdatePayload): Observable<Booking> {
    return this.http.patch<Booking>(this.url(`/api/bookings/${id}/status`), payload);
  }

  saveStatus(payload: {
    clientId: number | string;
    clientName?: string;
    status?: string;
    statusId?: number | null;
    scheduleDate?: string | null;
    notes?: string | null;
    staffNotes?: string | null;
    createdBy?: number | string | null;
    createdByName?: string | null;
    actionByRoleId?: number | null;
    branchHeadId?: number | string | null;
    branchHeadName?: string | null;
    assignedHeadDistrictId?: number | string | null;
    assignedHeadDistrictName?: string | null;
    assignedHeadAreaId?: number | string | null;
    assignedHeadAreaName?: string | null;
    districtId?: number | string | null;
    districtName?: string | null;
    areaId?: number | string | null;
    areaName?: string | null;
  }): Observable<{ success: boolean; message: string; data: any }> {
    return this.http.post<{ success: boolean; message: string; data: any }>(this.url('/api/status'), payload);
  }

  reassignBooking(id: string, payload: ReassignBookingPayload): Observable<Booking> {
    return this.http.post<Booking>(this.url(`/api/bookings/${id}/reassign`), payload);
  }

  // ---------------- History / Audit Trail ----------------

  getBookingHistoryById(bookingId: string | number, page = 1, limit = 10): Observable<{ history: BookingHistoryEntry[]; count: number; page: number; limit: number }> {
    if (isPlatformServer(this.platformId)) {
      return of({ history: [], count: 0, page: 1, limit: 10 });
    }
    const params = new HttpParams()
      .set('page', String(page))
      .set('limit', String(limit));

    return this.http.get<{ success: boolean; data: { history: any[]; count: number; page: number; limit: number } }>(
      this.url(`/api/booking-history/${bookingId}`),
      { params }
    ).pipe(
      map(res => {
        const rawHistory = res?.data?.history || [];
        const normalized: BookingHistoryEntry[] = rawHistory.map((item: any) => ({
          id: String(item.id || item.history_id || Math.random()),
          action: item.action || item.status_name || item.status || 'Status Updated',
          status: item.status_name || item.status || 'Pending',
          timestamp: item.created_at || item.createdAt || item.timestamp || new Date().toISOString(),
          performedBy: item.performed_by_name || item.performedBy || item.username || item.login_name || 'System',
          role: item.role_name || item.role || 'system',
          notes: item.notes || item.remarks || item.comments || ''
        }));
        return {
          history: normalized,
          count: res?.data?.count ?? normalized.length,
          page: res?.data?.page ?? page,
          limit: res?.data?.limit ?? limit
        };
      }),
      catchError(() => of({ history: [], count: 0, page: 1, limit }))
    );
  }

  getHistory(filter?: { bookingId?: string; role?: string; action?: string }): Observable<BookingHistoryEntry[]> {
    if (isPlatformServer(this.platformId)) {
      return of([]);
    }
    let params = new HttpParams();
    if (filter) {
      if (filter.bookingId) params = params.set('bookingId', filter.bookingId);
      if (filter.role) params = params.set('role', filter.role);
      if (filter.action) params = params.set('action', filter.action);
    }
    return this.http.get<BookingHistoryEntry[]>(this.url('/api/history'), { params }).pipe(
      catchError(() => of([]))
    );
  }

  // ---------------- Marketing & Site Content ----------------

  getServices(): Observable<ServiceItem[]> {
    return this.http.get<ServiceItem[]>(this.url('/api/services')).pipe(
      catchError(() => of([]))
    );
  }

  getTestimonials(): Observable<TestimonialItem[]> {
    return this.http.get<TestimonialItem[]>(this.url('/api/testimonials')).pipe(
      catchError(() => of([]))
    );
  }

  getSiteContent(): Observable<SiteContent> {
    return this.http.get<SiteContent>(this.url('/api/site-content')).pipe(
      catchError(() => of({
        companyName: 'SteelGuard Systems & Fitting',
        tagline: 'Precision Steel Door Installation & District Fitting Services',
        banners: [],
        stats: [],
        howItWorks: []
      }))
    );
  }

  // ---------------- Users Management ----------------

  getUsers(params?: { page?: number; limit?: number; search?: string; role?: string }): Observable<{ data: any[]; pagination: { total: number; page: number; limit: number; totalPages: number; roleCounts?: Record<string, number> } }> {
    let httpParams = new HttpParams();
    if (params) {
      if (params.page) httpParams = httpParams.set('page', params.page.toString());
      if (params.limit) httpParams = httpParams.set('limit', params.limit.toString());
      if (params.search) httpParams = httpParams.set('search', params.search);
      if (params.role) httpParams = httpParams.set('role', params.role);
    }

    if (isPlatformServer(this.platformId)) {
      return of({
        data: [],
        pagination: { total: 0, page: 1, limit: 10, totalPages: 1 }
      });
    }

    return this.http.get<{ success: boolean; data: any[]; pagination: any }>(this.url('/api/users'), { params: httpParams }).pipe(
      map(res => ({
        data: res?.data || [],
        pagination: res?.pagination || { total: res?.data?.length || 0, page: 1, limit: 10, totalPages: 1 }
      })),
      catchError(() => of({
        data: [],
        pagination: { total: 0, page: 1, limit: 10, totalPages: 1 }
      }))
    );
  }

  createUser(userData: any): Observable<any> {
    return this.http.post<{ success: boolean; data: any }>(this.url('/api/users'), userData).pipe(
      map(res => res?.data || res)
    );
  }

  updateUser(id: number | string, userData: any): Observable<any> {
    return this.http.put<{ success: boolean; data: any }>(this.url(`/api/users/${id}`), userData).pipe(
      map(res => res?.data || res)
    );
  }

  toggleUserStatus(id: number | string): Observable<any> {
    return this.http.patch<{ success: boolean; data: any }>(this.url(`/api/users/${id}/status`), {}).pipe(
      map(res => res?.data || res)
    );
  }

  deleteUser(id: number | string): Observable<any> {
    return this.http.delete(this.url(`/api/users/${id}`));
  }

  getAvailableBranchDistricts(userId?: number | string | null): Observable<District[]> {
    if (isPlatformServer(this.platformId)) {
      return of([]);
    }
    let params = new HttpParams();
    if (userId) {
      params = params.set('userId', String(userId));
    }
    return this.http.get<District[]>(this.url('/api/users/available-branch-districts'), { params }).pipe(
      catchError(() => of([]))
    );
  }

  getUserAssignedAreas(userId: number | string): Observable<Array<{ area_id: number; area_name: string; district_id: number; district_name: string }>> {
    if (isPlatformServer(this.platformId)) {
      return of([]);
    }
    return this.http.get<{ success: boolean; data: any[] }>(this.url(`/api/users/${userId}/areas`)).pipe(
      map(res => res?.data || []),
      catchError(() => of([]))
    );
  }
}
