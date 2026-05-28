import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AudioService } from '../../core/services/audio.service';
import { ThemeService } from '../../core/services/theme';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './settings.html',
  styleUrl: './settings.css'
})
export class Settings {
  public themeService = inject(ThemeService);
  public audioService = inject(AudioService);

  toggleTheme() {
    this.themeService.toggleTheme();
  }

  onVolumeChange(event: any) {
    const vol = parseFloat(event.target.value);
    this.audioService.setVolume(vol);
  }

  onSfxVolumeChange(event: any) {
    const vol = parseFloat(event.target.value);
    this.audioService.setSfxVolume(vol);
  }
}
