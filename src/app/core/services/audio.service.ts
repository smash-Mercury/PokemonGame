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
      const savedVol = localStorage.getItem('bgmVolume');
      if (savedVol !== null) this.currentVolume = parseFloat(savedVol);

      const savedSfx = localStorage.getItem('sfxVolume');
      if (savedSfx !== null) this.currentSfxVolume = parseFloat(savedSfx);

      this.bgm = new Audio('/sounds/Button_Smash.mp3');
      this.bgm.loop = true;
      this.bgm.volume = this.currentVolume;

      // 1. Ruta absoluta correcta y precarga
      this.buttonSfx = new Audio('/sounds/buttonInter.mp3');
      this.buttonSfx.load();

      // Escuchar cambios de ruta para reproducir la música correspondiente
      this.router.events.pipe(
        filter(event => event instanceof NavigationEnd)
      ).subscribe((event: any) => {
        if (event.url.includes('/arena-pvp')) {
          this.playBatallaMusica('PvP');
        } else if (event.url.includes('/arena')) {
          this.playBatallaMusica('IA');
        } else if (event.url !== '/login' && event.url !== '/register') {
          // En cualquier otra pantalla (home, coleccion, deck-builder, settings), reproducir menú
          this.playBgm();
        }
      });
    }
  }

  public playBatallaMusica(modo: 'IA' | 'PvP') {
    if (this.bgm) {
      this.bgm.pause(); // Detener pista actual
      
      const src = modo === 'IA' ? '/sounds/combatAI.mp3' : '/sounds/combatPvP.mp3';
      this.bgm = new Audio(src);
      this.bgm.loop = true;
      this.bgm.volume = this.currentVolume;
      this.bgm.play().catch(err => console.warn('BGM bloqueado:', err));
    }
  }

  public playBgm() {
    if (this.bgm && !this.bgm.src.includes('combat')) {
      this.bgm.play().catch(err => console.warn('BGM bloqueado por autoplay:', err));
    } else if (this.bgm) {
      // Si era música de combate, restauramos la original
      this.bgm.pause();
      this.bgm = new Audio('/sounds/Button_Smash.mp3');
      this.bgm.loop = true;
      this.bgm.volume = this.currentVolume;
      this.bgm.play().catch(err => console.warn('BGM bloqueado:', err));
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
      if (isPlatformBrowser(this.platformId)) {
        localStorage.setItem('bgmVolume', volume.toString());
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
      if (isPlatformBrowser(this.platformId)) {
        localStorage.setItem('sfxVolume', volume.toString());
      }
    }
  }

  public getSfxVolume(): number {
    return this.currentSfxVolume;
  }
}
