import '@angular/compiler';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { getTestBed, TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { DataService } from './data.service';
import { BrochuresService } from './services/brochures.service';
import { environment } from '../../environments/environment';

describe('Cloudflare R2 Direct Upload & Abort Flow (Step 3 & 4)', () => {
  beforeAll(() => {
    const testBed = getTestBed();
    if (!testBed.platform) {
      testBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    }
  });
  let httpMock: HttpTestingController;
  let dataService: DataService;
  let brochuresService: BrochuresService;
  let authServiceMock: { token: () => string; clearSession: ReturnType<typeof vi.fn> };

  const apiBase = environment.apiUrl.replace(/\/$/, '');

  beforeEach(() => {
    TestBed.resetTestingModule();
    authServiceMock = {
      token: () => 'test-jwt-token',
      clearSession: vi.fn()
    };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: authServiceMock },
        DataService,
        BrochuresService
      ]
    });

    httpMock = TestBed.inject(HttpTestingController);
    dataService = TestBed.inject(DataService);
    brochuresService = TestBed.inject(BrochuresService);
  });

  afterEach(() => {
    httpMock.verify();
    TestBed.resetTestingModule();
  });

  it('Step 4 Success: booking upload presigns metadata, PUTs directly to R2 without JWT, and returns /uploads/... path', () => {
    const file = new File(['door-photo'], 'site door.png', { type: 'image/png' });
    let result: any;

    dataService.uploadDocuments([file]).subscribe(res => {
      result = res;
    });

    const presignReq = httpMock.expectOne(`${apiBase}/uploads/presign`);
    expect(presignReq.request.method).toBe('POST');
    expect(presignReq.request.headers.get('Authorization')).toBe('Bearer test-jwt-token');
    expect(presignReq.request.body).toEqual({
      folder: 'uploads',
      files: [{ fileName: 'site door.png', contentType: 'image/png', fileSize: file.size }]
    });

    const r2Url = 'https://test-bucket.538b13d4.r2.cloudflarestorage.com/uploads/179-site_door.png?X-Amz-Signature=abc';
    presignReq.flush({
      success: true,
      items: [
        {
          uploadUrl: r2Url,
          key: 'uploads/179-site_door.png',
          filePath: '/uploads/179-site_door.png',
          publicUrl: 'https://cdn.example.com/uploads/179-site_door.png',
          fileName: '179-site_door.png',
          originalName: 'site door.png',
          contentType: 'image/png',
          fileSize: file.size,
          expiresIn: 300
        }
      ]
    });

    const putReq = httpMock.expectOne(r2Url);
    expect(putReq.request.method).toBe('PUT');
    expect(putReq.request.headers.has('Authorization')).toBe(false);
    expect(putReq.request.withCredentials).toBe(false);
    expect(putReq.request.headers.get('Content-Type')).toBe('image/png');
    expect(putReq.request.body).toBe(file);
    putReq.flush('', { status: 200, statusText: 'OK' });

    expect(result).toBeDefined();
    expect(result.urls).toEqual(['/uploads/179-site_door.png']);
    expect(result.files[0].filePath).toBe('/uploads/179-site_door.png');
  });

  it('Step 4 Success: brochure upload presigns, PUTs to R2, then saves path-only JSON to /api/brochures', () => {
    const file = new File(['pdf-bytes'], 'catalog.pdf', { type: 'application/pdf' });
    let created: any;

    brochuresService.uploadBrochure('Steel Door Catalog', '2026 Brochure', file).subscribe(res => {
      created = res;
    });

    const presignReq = httpMock.expectOne(`${apiBase}/uploads/presign`);
    expect(presignReq.request.body.folder).toBe('uploads/brochures');
    expect(presignReq.request.body.title).toBe('Steel Door Catalog');

    const r2Url = 'https://test-bucket.538b13d4.r2.cloudflarestorage.com/uploads/brochures/179-catalog.pdf?X-Amz-Signature=xyz';
    presignReq.flush({
      success: true,
      items: [
        {
          uploadUrl: r2Url,
          key: 'uploads/brochures/179-catalog.pdf',
          filePath: '/uploads/brochures/179-catalog.pdf',
          publicUrl: 'https://cdn.example.com/uploads/brochures/179-catalog.pdf',
          fileName: '179-catalog.pdf',
          originalName: 'catalog.pdf',
          contentType: 'application/pdf',
          fileSize: file.size,
          expiresIn: 300
        }
      ]
    });

    const putReq = httpMock.expectOne(r2Url);
    expect(putReq.request.method).toBe('PUT');
    expect(putReq.request.headers.has('Authorization')).toBe(false);
    putReq.flush('', { status: 200, statusText: 'OK' });

    const saveReq = httpMock.expectOne(`${apiBase}/brochures`);
    expect(saveReq.request.method).toBe('POST');
    expect(saveReq.request.body instanceof FormData).toBe(false);
    expect(saveReq.request.body).toEqual({
      title: 'Steel Door Catalog',
      description: '2026 Brochure',
      fileName: '179-catalog.pdf',
      originalName: 'catalog.pdf',
      filePath: '/uploads/brochures/179-catalog.pdf',
      fileSize: file.size,
      mimeType: 'application/pdf'
    });
    saveReq.flush({
      success: true,
      data: { id: 10, title: 'Steel Door Catalog', file_path: 'uploads/brochures/179-catalog.pdf' }
    });

    expect(created.id).toBe(10);
  });

  it('Step 4 Abort: stops immediately and never calls DB attach/brochures or clears auth when R2 PUT fails', () => {
    const docFile = new File(['abc'], 'photo.jpg', { type: 'image/jpeg' });
    let docErr: any = null;

    dataService.uploadDocuments([docFile], 42).subscribe({
      next: () => {
        throw new Error('Should not succeed when R2 PUT fails');
      },
      error: (err) => {
        docErr = err;
      }
    });

    const presign1 = httpMock.expectOne(`${apiBase}/uploads/presign`);
    const r2FailUrl1 = 'https://r2.example.com/fail-booking';
    presign1.flush({
      success: true,
      items: [
        {
          uploadUrl: r2FailUrl1,
          key: 'uploads/fail.jpg',
          filePath: '/uploads/fail.jpg',
          publicUrl: 'https://cdn.example.com/uploads/fail.jpg',
          fileName: 'fail.jpg',
          originalName: 'photo.jpg',
          contentType: 'image/jpeg',
          fileSize: docFile.size,
          expiresIn: 300
        }
      ]
    });

    const put1 = httpMock.expectOne(r2FailUrl1);
    put1.flush('AccessDenied', { status: 403, statusText: 'Forbidden' });

    // Confirm /api/uploads/attach was NEVER called and user session was NOT cleared
    httpMock.expectNone(`${apiBase}/uploads/attach`);
    expect(authServiceMock.clearSession).not.toHaveBeenCalled();
    expect(docErr?.error?.error).toContain('Cloudflare R2 upload failed');

    // Now verify Brochure abort when R2 network fails (CORS / offline)
    const pdfFile = new File(['pdf'], 'cat.pdf', { type: 'application/pdf' });
    let brochureErr: any = null;

    brochuresService.uploadBrochure('Fail Brochure', '', pdfFile).subscribe({
      next: () => {
        throw new Error('Should not save brochure when R2 PUT fails');
      },
      error: (err) => {
        brochureErr = err;
      }
    });

    const presign2 = httpMock.expectOne(`${apiBase}/uploads/presign`);
    const r2FailUrl2 = 'https://r2.example.com/fail-brochure';
    presign2.flush({
      success: true,
      items: [
        {
          uploadUrl: r2FailUrl2,
          key: 'uploads/brochures/fail.pdf',
          filePath: '/uploads/brochures/fail.pdf',
          publicUrl: 'https://cdn.example.com/uploads/brochures/fail.pdf',
          fileName: 'fail.pdf',
          originalName: 'cat.pdf',
          contentType: 'application/pdf',
          fileSize: pdfFile.size,
          expiresIn: 300
        }
      ]
    });

    const put2 = httpMock.expectOne(r2FailUrl2);
    put2.error(new ProgressEvent('error'));

    httpMock.expectNone(`${apiBase}/brochures`);
    expect(authServiceMock.clearSession).not.toHaveBeenCalled();
    expect(brochureErr?.error?.error).toContain('Upload aborted');
  });

  it('Step 3 View URLs: keeps external R2 URLs untouched even in non-production localhost dev', () => {
    const r2BrochureUrl = 'https://files.example.com/uploads/brochures/179-catalog.pdf';
    expect(
      brochuresService.getViewUrl({
        id: 1,
        title: 'Catalog',
        file_name: '179-catalog.pdf',
        original_name: 'catalog.pdf',
        file_path: 'uploads/brochures/179-catalog.pdf',
        file_url: r2BrochureUrl,
        created_at: '2026-11-30'
      })
    ).toBe(r2BrochureUrl);
  });
});
