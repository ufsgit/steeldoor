import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { AuthService } from '../../../core/auth.service';
import { ToastService } from '../../../shared/toast/toast.service';
import { SITE_CONFIG } from '../../../core/site-config';

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule],
  template: `
    <div class="min-h-screen w-full bg-background flex flex-col items-center justify-center p-4 sm:p-6 animate-fadeIn">
      <div class="w-full max-w-md bg-surface rounded-3xl border border-border shadow-elevated overflow-hidden">
        <!-- Brand Header -->
        <div class="p-6 border-b border-border bg-surface-muted/30 flex items-center gap-3.5">
          <img
            [src]="siteConfig.logo"
            [alt]="siteConfig.brandName"
            class="w-11 h-11 rounded-2xl object-cover shadow-soft shrink-0"
          />
          <div>
            <h1 class="text-lg font-black text-text leading-tight">Sign In to {{ siteConfig.brandName }}</h1>
            <p class="text-xs text-text-muted mt-0.5">Enter your registered username and password.</p>
          </div>
        </div>

        <!-- Login Form Body -->
        <div class="p-6 space-y-5">
          <form [formGroup]="loginForm" (ngSubmit)="onSubmit()" class="space-y-4">
            <div class="space-y-1.5">
              <label for="login-username" class="block text-xs font-bold text-text">Username</label>
              <div class="relative">
                <div class="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-text-muted">
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/>
                  </svg>
                </div>
                <input
                  id="login-username"
                  type="text"
                  formControlName="username"
                  placeholder="Enter your username"
                  autocomplete="username"
                  class="w-full text-xs pl-10 pr-3.5 py-3 rounded-xl border border-border bg-background text-text focus:outline-none focus:ring-2 focus:ring-accent transition-all"
                />
              </div>
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <label for="login-password" class="block text-xs font-bold text-text">Password</label>
                <button
                  type="button"
                  (click)="togglePasswordVisibility()"
                  class="text-[11px] font-semibold text-text-muted hover:text-primary transition-colors cursor-pointer"
                >
                  {{ showPassword() ? 'Hide' : 'Show' }}
                </button>
              </div>
              <div class="relative">
                <div class="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-text-muted">
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>
                  </svg>
                </div>
                <input
                  id="login-password"
                  [type]="showPassword() ? 'text' : 'password'"
                  formControlName="password"
                  placeholder="Enter your password"
                  autocomplete="current-password"
                  class="w-full text-xs pl-10 pr-3.5 py-3 rounded-xl border border-border bg-background text-text focus:outline-none focus:ring-2 focus:ring-accent transition-all"
                />
              </div>
            </div>

            <button
              type="submit"
              [disabled]="loginForm.invalid || isLoading()"
              class="w-full py-3.5 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-text-inverted text-xs font-bold shadow-soft transition-all flex items-center justify-center gap-2 cursor-pointer mt-1"
            >
              @if (isLoading()) {
                <span class="w-4 h-4 border-2 border-text-inverted border-t-transparent rounded-full animate-spin"></span>
                <span>Signing In...</span>
              } @else {
                <span>Sign In</span>
                <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5l7 7m0 0l-7 7m7-7H3"/>
                </svg>
              }
            </button>
          </form>

          <div class="pt-3 border-t border-border/60 text-center">
            <a
              routerLink="/"
              class="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted hover:text-primary transition-colors"
            >
              <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"/>
              </svg>
              <span>Back to Home</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  `
})
export class LoginComponent implements OnInit {
  readonly siteConfig = SITE_CONFIG;

  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private title = inject(Title);

  isLoading = signal(false);
  showPassword = signal(false);
  loginForm!: FormGroup;

  ngOnInit(): void {
    this.title.setTitle(`Sign In | ${this.siteConfig.brandName}`);
    this.loginForm = this.fb.group({
      username: ['', Validators.required],
      password: ['', Validators.required]
    });
  }

  togglePasswordVisibility(): void {
    this.showPassword.update(prev => !prev);
  }

  onSubmit(): void {
    if (this.loginForm.invalid) return;

    this.isLoading.set(true);
    const { username, password } = this.loginForm.value;

    this.auth.login(username.trim(), password).subscribe({
      next: res => {
        this.isLoading.set(false);
        this.toast.success(
          `Welcome back, ${res.user.name}! You have signed in successfully.`,
          'Signed In!'
        );
        const redirect = this.auth.getRedirectUrlForRole(res.user.role);
        this.router.navigate([redirect]);
      },
      error: err => {
        this.isLoading.set(false);
        const errMsg = err?.error?.error || err?.error?.message || 'Invalid username or password.';
        this.toast.error(errMsg);
      }
    });
  }
}
