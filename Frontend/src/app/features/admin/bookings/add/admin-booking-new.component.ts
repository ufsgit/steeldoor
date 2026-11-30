import { Component, inject, OnInit, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { DataService } from '../../../../core/data.service';
import { AuthService } from '../../../../core/auth.service';
import { ToastService } from '../../../../shared/toast/toast.service';
import { DistrictDropdownComponent, DropdownComponent, DropdownOption } from '../../../../shared/components';
import { District, AreaItem, Booking, CreateBookingPayload } from '../../../../core/models';

@Component({
  selector: 'app-booking-new',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, DistrictDropdownComponent, DropdownComponent],
  template: `
    <div class="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 animate-fadeIn">
      
      <!-- Back Link & Header -->
      <div class="mb-6 pb-4 border-b border-gray-200">
        <div>
          <button
            type="button"
            (click)="goBack()"
            class="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-gray-900 transition-colors mb-2 cursor-pointer"
          >
            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"/>
            </svg>
            <span>{{ backButtonLabel }}</span>
          </button>
          <h1 class="text-2xl font-bold text-gray-900 tracking-tight">New Booking</h1>
        </div>
      </div>

      <!-- Main Form Card -->
      <form (ngSubmit)="saveBooking()" class="bg-white rounded-2xl border border-gray-200 shadow-xs p-6 space-y-6">
        
        <!-- Section 1: Customer Details & Fitting Locality (4 Columns) -->
        <div>
          <h2 class="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4 pb-2 border-b border-gray-100 flex items-center gap-2">
            <span class="w-2 h-2 rounded-full bg-[#ea1f25]"></span>
            <span>Customer & Location Details</span>
          </h2>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <!-- Col 1: Customer Name (name) -->
            <div>
              <label class="block text-xs font-bold text-gray-700 mb-1.5">
                Customer Name <span class="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="name"
                [(ngModel)]="name"
                required
                maxlength="150"
                placeholder="e.g. John Mathew"
                class="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#ea1f25]"
              />
              @if (!name.trim() && name.length > 0) {
                <p class="text-[10px] text-red-500 mt-1">Customer Name cannot be empty.</p>
              }
            </div>

            <!-- Col 2: Mobile (mobile) -->
            <div>
              <label class="block text-xs font-bold text-gray-700 mb-1.5">
                Mobile Number <span class="text-red-500">*</span>
              </label>
              <input
                type="tel"
                inputmode="numeric"
                name="mobile"
                [(ngModel)]="mobile"
                (keypress)="allowOnlyNumbers($event)"
                (paste)="onMobilePaste($event)"
                (input)="onMobileInput($event)"
                required
                maxlength="25"
                placeholder="e.g. 9847012345"
                class="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#ea1f25] font-mono"
              />
              @if (!mobile.trim() && mobile.length > 0) {
                <p class="text-[10px] text-red-500 mt-1">Mobile Number cannot be empty.</p>
              } @else if (mobile.trim() && !isNumeric(mobile)) {
                <p class="text-[10px] text-red-500 mt-1">Only numbers (digits) are allowed.</p>
              }
            </div>

            <!-- Col 3: District Dropdown (Searchable) -->
            <div>
              <label class="block text-xs font-bold text-gray-700 mb-1.5">
                District <span class="text-red-500">*</span>
              </label>
              <app-district-dropdown
                [districts]="districts()"
                [selectedDistrict]="selectedDistrictObj()"
                placeholder="Select District"
                (districtChange)="onDistrictChange($event)"
              ></app-district-dropdown>
            </div>

            <!-- Col 4: Area Dropdown (Searchable, filtered by district) -->
            <div>
              <label class="block text-xs font-bold text-gray-700 mb-1.5">
                Area / Locality <span class="text-red-500">*</span>
                @if (!districtId) {
                  <span class="text-[10px] text-amber-600 font-normal italic ml-1">Select district first</span>
                }
              </label>
              <app-dropdown
                [options]="areaDropdownOptions()"
                [ngModel]="areaName"
                name="area"
                [searchable]="true"
                [disabled]="!districtId"
                placeholder="Select Area"
                (ngModelChange)="onAreaSelected($event)"
              ></app-dropdown>
            </div>
          </div>

          <!-- Full Width Address (address) -->
          <div class="mt-4">
            <label class="block text-xs font-bold text-gray-700 mb-1.5">
              Full Address <span class="text-red-500">*</span>
            </label>
            <textarea
              name="address"
              [(ngModel)]="address"
              required
              maxlength="1000"
              rows="2"
              placeholder="Door No, Street Name, Landmark, Post"
              class="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#ea1f25]"
            ></textarea>
          </div>
        </div>

        <!-- Section 2: Installation Description (notes) -->
        <div>
          <h2 class="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4 pb-2 border-b border-gray-100 flex items-center gap-2">
            <span class="w-2 h-2 rounded-full bg-[#ea1f25]"></span>
            <span>Installation Description</span>
          </h2>
          <textarea
            name="notes"
            [(ngModel)]="notes"
            maxlength="1000"
            rows="3"
            placeholder="Fitting requirements, door specifications, masonry status, delivery notes..."
            class="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#ea1f25]"
          ></textarea>
        </div>

        <!-- Google Map Link -->
        <div>
          <h2 class="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4 pb-2 border-b border-gray-100 flex items-center justify-between">
            <span class="flex items-center gap-2">
              <span class="w-2 h-2 rounded-full bg-[#ea1f25]"></span>
              <span>GOOGLE MAP LINK</span>
            </span>
            <span class="text-xs font-normal normal-case text-gray-400">Optional</span>
          </h2>
          <div>
            <input
              type="url"
              name="mapLink"
              [(ngModel)]="mapLink"
              placeholder="Paste Google Maps URL (e.g. https://maps.app.goo.gl/... or https://maps.google.com/?q=...)"
              class="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#ea1f25]"
            />
          </div>
        </div>

        <!-- Section 3: Documents / Uploads (documents) -->
        <div>
          <h2 class="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4 pb-2 border-b border-gray-100 flex items-center gap-2">
            <span class="w-2 h-2 rounded-full bg-[#ea1f25]"></span>
            <span>Documents</span>
          </h2>

          <div class="space-y-3">
            <label
              class="border-2 border-dashed border-gray-300 hover:border-[#ea1f25] rounded-2xl p-6 flex flex-col items-center justify-center cursor-pointer transition-colors bg-gray-50/50 hover:bg-[#ea1f25]/5"
            >
              <input
                type="file"
                multiple
                (change)="onFilesSelected($event)"
                class="hidden"
                accept="image/*,.pdf,.doc,.docx"
              />
              <svg class="w-8 h-8 text-gray-400 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/>
              </svg>
              <span class="text-xs font-semibold text-gray-700">Click or drag files here to upload</span>
              <span class="text-[11px] text-gray-400 mt-0.5">Images, PDFs, site measurements (Up to 10 files)</span>
            </label>

            @if (isUploading()) {
              <div class="text-xs text-[#ea1f25] font-semibold flex items-center gap-2">
                <svg class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                </svg>
                <span>Uploading files...</span>
              </div>
            }

            @if (selectedFiles().length > 0) {
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2">
                @for (file of selectedFiles(); track file.name; let i = $index) {
                  <div class="flex items-center justify-between p-2.5 rounded-xl border border-gray-200 bg-white text-xs">
                    <div class="flex items-center gap-2 truncate">
                      <svg class="w-4 h-4 text-gray-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                      </svg>
                      <span class="truncate font-medium text-gray-800">{{ file.name }}</span>
                    </div>
                    <button
                      type="button"
                      (click)="removeDoc(i)"
                      class="text-red-500 hover:text-red-700 ml-2 cursor-pointer p-1"
                      title="Remove"
                    >
                      <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
                      </svg>
                    </button>
                  </div>
                }
              </div>
            }
          </div>
        </div>

        <!-- Bottom Form Actions -->
        <div class="pt-5 border-t border-gray-200 flex items-center justify-end gap-3">
          <button
            type="button"
            (click)="goBack()"
            class="px-5 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            [disabled]="isSubmitting || !name.trim() || name.length > 150 || !mobile.trim() || !isNumeric(mobile) || mobile.length > 25 || address.length > 1000 || notes.length > 1000"
            class="px-6 py-2.5 rounded-xl bg-[#ea1f25] hover:bg-[#c5161b] disabled:opacity-50 text-white text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-2"
          >
            @if (isSubmitting) {
              <svg class="w-4 h-4 animate-spin text-white" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
              </svg>
              <span>Saving...</span>
            } @else {
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/>
              </svg>
              <span>Save Booking</span>
            }
          </button>
        </div>

      </form>
    </div>
  `
})
export class BookingNewComponent implements OnInit {
  private dataService = inject(DataService);
  authService = inject(AuthService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private title = inject(Title);

  readonly returnUrl: string;
  private readonly openedFromAdmin: boolean;

  constructor() {
    const currentNav = this.router.getCurrentNavigation();
    const prevNav = currentNav?.previousNavigation;
    const rawPrev = prevNav?.finalUrl?.toString() || prevNav?.extractedUrl?.toString() || '';
    const navTarget = currentNav?.extractedUrl?.toString() || currentNav?.finalUrl?.toString() || '';
    const hashPath = (typeof window !== 'undefined' && window.location.hash)
      ? window.location.hash.replace(/^#/, '')
      : '';
    const targetUrl = navTarget || hashPath || this.router.url || '';
    const isAdminRoute = targetUrl.startsWith('/admin');

    const prevBasePath = rawPrev.split('?')[0].split('#')[0];
    const isValidPrev = Boolean(
      rawPrev &&
      prevBasePath !== '/bookings/new' &&
      prevBasePath !== '/admin/bookings/new' &&
      prevBasePath !== '/services' &&
      prevBasePath !== '/book-now' &&
      prevBasePath !== '/login'
    );

    this.returnUrl = isValidPrev ? rawPrev : (isAdminRoute ? '/admin/bookings' : '/');
    this.openedFromAdmin = this.returnUrl.startsWith('/admin');
  }

  get backButtonLabel(): string {
    if (this.returnUrl === '/') return 'Back to Home';
    if (this.returnUrl.startsWith('/admin')) return 'Back to Bookings';
    return 'Back';
  }

  // Form Fields matching create_booking SP
  name: string = '';
  mobile: string = '';
  address: string = '';
  notes: string = '';
  mapLink: string = '';
  status: string = 'NEW';

  // System auto-resolved location fields
  stateId: number = 1;
  stateName: string = 'Kerala';
  districtId: number | null = null;
  districtName: string = '';
  areaId: number | null = null;
  areaName: string = '';

  // Branch Head assignment
  branchHeadId: number | null = null;
  branchHeadName: string | null = null;

  // Auth context
  loginRoleId: number | null = null;
  loginId: number | null = null;
  loginName: string | null = null;

  // Documents
  selectedFiles = signal<File[]>([]);
  documents = computed(() => this.selectedFiles().map(f => f.name));
  isUploading = signal(false);
  isSubmitting = false;

  // Options
  districts = signal<District[]>([]);
  districtAreas = signal<AreaItem[]>([]);

  selectedDistrictObj = computed(() => {
    return this.districts().find(d => d.name === this.districtName || Number(d.id) === this.districtId) || null;
  });

  areaDropdownOptions = computed<DropdownOption[]>(() => {
    return this.districtAreas().map(a => ({
      label: a.name,
      value: a.name,
      subtext: a.pincode ? `PIN: ${a.pincode}` : undefined
    }));
  });

  ngOnInit(): void {
    this.title.setTitle('New Booking | SteelGuard');

    // Auto-resolve identity from authenticated session
    const u = this.authService.currentUser();
    if (u) {
      this.loginRoleId = Number(u.roleId ?? u.dbRoleId) || null;
      this.loginId = Number(u.id) || null;
      this.loginName = u.name || u.username || null;
      this.stateId = Number(u.stateId) || 1;
      this.stateName = u.stateName || 'Kerala';

      // If branch head, lock district
      if (this.loginRoleId === 3) {
        if (u.districtName) {
          this.districtName = u.districtName.replace(/\s+Hub$/i, '').trim();
        }
        if (u.districtId) {
          this.districtId = Number(u.districtId) || null;
        }
        if (u.name) {
          this.branchHeadName = u.name;
          this.branchHeadId = this.loginId;
        }
      }
    } else {
      this.loginRoleId = 5;
      this.loginId = null;
      this.loginName = 'customer';
    }

    this.loadDistricts();
  }

  loadDistricts(): void {
    this.dataService.getDropdownDistricts().subscribe({
      next: dists => {
        this.districts.set(dists);
        if (this.districtId) {
          this.loadAreasForDistrict(this.districtId);
        }
      }
    });
  }

  loadAreasForDistrict(districtId: number | string): void {
    this.dataService.getAreasByDistrict(districtId).subscribe({
      next: areas => {
        this.districtAreas.set(areas);
      }
    });
  }

  onDistrictChange(district: District | null): void {
    if (!district) return;
    this.districtName = district.name;
    this.districtId = Number(district.id) || null;
    this.areaName = '';
    this.areaId = null;
    this.branchHeadName = null;
    this.branchHeadId = null;
    this.loadAreasForDistrict(district.id);
  }

  onAreaSelected(selectedName: string): void {
    const matched = this.districtAreas().find(a => a.name === selectedName);
    if (matched) {
      this.areaId = Number(matched.id) || null;
      this.areaName = matched.name;
    }
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    const files = Array.from(input.files);
    const combined = [...this.selectedFiles(), ...files].slice(0, 10);
    this.selectedFiles.set(combined);
    input.value = '';
  }

  removeDoc(index: number): void {
    this.selectedFiles.update(prev => prev.filter((_, i) => i !== index));
  }

  getFilename(url: string): string {
    if (!url) return '';
    try {
      const parts = url.split('/');
      return parts[parts.length - 1] || url;
    } catch {
      return url;
    }
  }

  allowOnlyNumbers(event: KeyboardEvent): boolean {
    const charCode = event.which ? event.which : event.keyCode;
    if (event.ctrlKey || event.metaKey || event.altKey) return true;
    if (charCode >= 48 && charCode <= 57) {
      return true;
    }
    event.preventDefault();
    return false;
  }

  onMobilePaste(event: ClipboardEvent): void {
    event.preventDefault();
    const pastedText = event.clipboardData?.getData('text') || '';
    const digitsOnly = pastedText.replace(/\D/g, '');
    const current = this.mobile || '';
    this.mobile = (current + digitsOnly).slice(0, 25);
  }

  onMobileInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input) {
      const sanitized = input.value.replace(/\D/g, '');
      this.mobile = sanitized;
      input.value = sanitized;
    }
  }

  isNumeric(val: string): boolean {
    if (!val) return false;
    return /^\d+$/.test(val.trim());
  }

  goBack(): void {
    this.router.navigateByUrl(this.returnUrl);
  }

  saveBooking(): void {
    if (!this.name.trim() || !this.mobile.trim() || !this.address.trim()) {
      this.toast.error('Please fill in Name, Mobile Number, and Address.');
      return;
    }

    if (this.name.length > 150) {
      this.toast.error('Customer Name cannot exceed 150 characters.');
      return;
    }

    if (this.mobile.length > 25) {
      this.toast.error('Mobile Number cannot exceed 25 characters.');
      return;
    }

    if (!this.isNumeric(this.mobile)) {
      this.toast.error('Mobile Number must contain only digits.');
      return;
    }

    if (this.address.length > 1000) {
      this.toast.error('Full Address cannot exceed 1000 characters.');
      return;
    }

    if (this.notes.length > 1000) {
      this.toast.error('Notes cannot exceed 1000 characters.');
      return;
    }

    this.isSubmitting = true;

    const filesToUpload = this.selectedFiles();
    if (filesToUpload.length > 0) {
      this.isUploading.set(true);
      this.dataService.uploadDocuments(filesToUpload).subscribe({
        next: (res) => {
          this.isUploading.set(false);
          const urls = (res && res.urls && res.urls.length > 0) ? res.urls : [];
          this.executeCreateBooking(urls);
        },
        error: (err) => {
          this.isUploading.set(false);
          this.isSubmitting = false;
          this.toast.error(err?.error?.error || 'Failed to upload document.');
        }
      });
    } else {
      this.executeCreateBooking([]);
    }
  }

  private executeCreateBooking(uploadedUrls: string[]): void {
    // DDL matching payload
    const payload: CreateBookingPayload = {
      name: this.name.trim(),
      mobile: this.mobile.trim(),
      address: this.address.trim(),
      notes: this.notes.trim() || null,
      mapLink: this.mapLink.trim() || null,
      status: this.status || 'NEW',
      loginRoleId: this.loginRoleId,
      loginId: this.loginId,
      loginName: this.loginName,
      stateId: this.stateId,
      stateName: this.stateName,
      districtId: this.districtId,
      district_id: this.districtId,
      districtName: this.districtName,
      district_name: this.districtName,
      areaId: this.areaId,
      area_id: this.areaId,
      areaName: this.areaName.trim() || undefined,
      area_name: this.areaName.trim() || undefined,
      area: this.areaName.trim() || undefined,
      branchHeadId: this.branchHeadId ?? null,
      branch_head_id: this.branchHeadId ?? null,
      branchHeadName: this.branchHeadName || null,
      branch_head_name: this.branchHeadName || null,
      documents: uploadedUrls,

      // UI compatibility aliases
      clientName: this.name.trim(),
      contactPhone: this.mobile.trim()
    };

    this.dataService.createBooking(payload).subscribe({
      next: () => {
        this.isSubmitting = false;
        if (this.openedFromAdmin) {
          this.toast.success(
            'The new booking has been saved and added to your bookings list.',
            'Booking Created!'
          );
        } else if (this.authService.isAuthenticated()) {
          this.toast.success(
            'The new booking has been saved successfully.',
            'Booking Completed!',
            6000
          );
        } else {
          this.toast.success(
            'Your booking has been completed successfully. Our agent will contact you as soon as possible.',
            'Booking Completed!',
            6000
          );
        }
        this.router.navigateByUrl(this.returnUrl);
      },
      error: err => {
        this.isSubmitting = false;
        this.toast.error(err?.error?.error || 'Failed to create booking. Please try again.');
      }
    });
  }
}

// Backward compatibility alias
export const AdminBookingNewComponent = BookingNewComponent;
export type AdminBookingNewComponent = BookingNewComponent;
