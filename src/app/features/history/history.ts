import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HistoryService, PartidaHistorial } from '../../core/services/history.service';
import { AudioService } from '../../core/services/audio.service';

@Component({
  selector: 'app-history',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './history.html',
  styleUrl: './history.css'
})
export class MatchHistoryComponent implements OnInit {
  historial: PartidaHistorial[] = [];
  loading = true;
  error: string | null = null;

  constructor(
    private historyService: HistoryService,
    private audioService: AudioService,
    private cdr: ChangeDetectorRef
  ) {}

  async ngOnInit() {
    try {
      this.historial = await this.historyService.getHistorial();
    } catch (e: any) {
      console.error(e);
      // Supabase errors have a `message` property we can show to the user
      this.error = e?.message ? `Error de Base de Datos: ${e.message}` : 'No se pudo cargar el historial de partidas.';
    } finally {
      this.loading = false;
      this.cdr.detectChanges(); // Forzar actualización de UI si Supabase resuelve fuera de NgZone
    }
  }

  playSfx() {
    this.audioService.playButtonSfx();
  }

  getResultadoClass(resultado: string): string {
    return resultado.toLowerCase() === 'victoria' ? 'win' : 'loss';
  }
}
