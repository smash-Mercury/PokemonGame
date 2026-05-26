import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';

@Injectable({
  providedIn: 'root'
})
export class AudioService {
  private bgm: HTMLAudioElement | null = null;
  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);
  private currentVolume = 0.4; // Valor por defecto

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.bgm = new Audio('/sounds/Button_Smash.mp3');
      this.bgm.loop = true;
      this.bgm.volume = this.currentVolume;

      // Escuchar cambios de ruta para apagar la música en batallas
      this.router.events.pipe(
        filter(event => event instanceof NavigationEnd)
      ).subscribe((event: any) => {
        if (event.url.includes('/arena')) {
          this.pauseBgm();
        } else if (event.url !== '/login' && event.url !== '/register') {
          // En cualquier otra pantalla (home, coleccion, deck-builder), intentar reproducir
          this.playBgm();
        }
      });
    }
  }

  public playBgm() {
    if (this.bgm) {
      this.bgm.play().catch(err => console.warn('BGM bloqueado por autoplay:', err));
    }
  }

  public pauseBgm() {
    if (this.bgm) {
      this.bgm.pause();
    }
  }

  public setVolume(volume: number) {
    if (volume >= 0 && volume <= 1) {
      this.currentVolume = volume;
      if (this.bgm) {
        this.bgm.volume = volume;
      }
    }
  }

  public getVolume(): number {
    return this.bgm ? this.bgm.volume : this.currentVolume;
  }
}
