import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';

@Injectable({
  providedIn: 'root'
})
export class AudioService {
  private bgm: HTMLAudioElement | null = null;
  private buttonSfx: HTMLAudioElement | null = null;
  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);
  private currentVolume = 0.4; // Volumen de música
  private currentSfxVolume = 0.6; // Volumen de SFX

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.bgm = new Audio('/sounds/Button_Smash.mp3');
      this.bgm.loop = true;
      this.bgm.volume = this.currentVolume;

      this.buttonSfx = new Audio('/sounds/buttonInter.mp3');
      this.buttonSfx.load();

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

  public playButtonSfx() {
    if (this.buttonSfx) {
      this.buttonSfx.currentTime = 0;
      this.buttonSfx.volume = this.currentSfxVolume;
      this.buttonSfx.play().catch(error => {
        console.error('Error al reproducir audio (buttonInter.mp3):', error);
      });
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
    return this.currentVolume;
  }

  public setSfxVolume(volume: number) {
    if (volume >= 0 && volume <= 1) {
      this.currentSfxVolume = volume;
      if (this.buttonSfx) {
        this.buttonSfx.volume = volume;
      }
    }
  }

  public getSfxVolume(): number {
    return this.currentSfxVolume;
  }
}
