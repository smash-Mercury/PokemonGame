import { Injectable, signal } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class ThemeService {
  public isDarkMode = signal<boolean>(false);

  constructor() {
    this.initTheme();
  }

  private initTheme() {
    if (typeof window !== 'undefined' && window.localStorage) {
      const savedTheme = localStorage.getItem('theme');
      if (savedTheme) {
        this.isDarkMode.set(savedTheme === 'dark');
      } else {
        // Por defecto Light Mode como solicitó el usuario, NO prefers-color-scheme
        this.isDarkMode.set(false);
      }
      this.applyTheme(this.isDarkMode());
    }
  }

  public toggleTheme() {
    const newValue = !this.isDarkMode();
    this.isDarkMode.set(newValue);
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem('theme', newValue ? 'dark' : 'light');
    }
    this.applyTheme(newValue);
  }

  private applyTheme(isDark: boolean) {
    if (typeof document !== 'undefined') {
      if (isDark) {
        document.body.classList.add('dark-mode');
        document.body.classList.remove('light-mode');
      } else {
        document.body.classList.add('light-mode');
        document.body.classList.remove('dark-mode');
      }
    }
  }
}
