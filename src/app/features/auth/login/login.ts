import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { SupabaseService } from '../../../core/services/supabase';
import { AudioService } from '../../../core/services/audio.service';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  private fb = inject(FormBuilder);
  private supabaseService = inject(SupabaseService);
  private audioService = inject(AudioService);
  private router = inject(Router);

  loginForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  loading = false;
  errorMessage = '';
  successMessage = '';

  async onSubmit() {
    if (this.loginForm.invalid) return;

    this.loading = true;
    this.errorMessage = '';
    this.successMessage = '';
    const { email, password } = this.loginForm.value;

    try {
      await this.supabaseService.signIn(email!, password!);
      this.audioService.playBgm();
      this.router.navigate(['/home']);
    } catch (error: any) {
      this.errorMessage = error.message || 'Error al iniciar sesión';
    } finally {
      this.loading = false;
    }
  }

  async resetPassword() {
    const email = this.loginForm.get('email')?.value;
    if (!email) {
      this.errorMessage = 'Por favor, ingresa tu correo electrónico arriba para enviarte el enlace.';
      return;
    }

    this.loading = true;
    this.errorMessage = '';
    this.successMessage = '';

    try {
      await this.supabaseService.resetPasswordForEmail(email);
      this.successMessage = '¡Enlace de recuperación enviado! Revisa tu bandeja de entrada.';
    } catch (error: any) {
      this.errorMessage = error.message || 'Error al solicitar el restablecimiento de contraseña.';
    } finally {
      this.loading = false;
    }
  }
}
