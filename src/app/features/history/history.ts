import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HistoryService, PartidaHistorial } from '../../core/services/history.service';
import { AudioService } from '../../core/services/audio.service';
import { PokemonCard } from '../../shared/components/pokemon-card/pokemon-card';

@Component({
  selector: 'app-history',
  standalone: true,
  imports: [CommonModule, RouterModule, PokemonCard],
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
      const data = await this.historyService.getHistorial();
      // Enriquecer las cartas con la imagen calculada para que app-pokemon-card funcione bien
      this.historial = data.map(partida => {
        if (partida.cartas_utilizadas) {
          partida.cartas_utilizadas = partida.cartas_utilizadas.map(carta => ({
            ...carta,
            image: this.getCardImage(carta)
          }));
        }
        if (partida.cartas_oponente) {
          partida.cartas_oponente = partida.cartas_oponente.map(carta => ({
            ...carta,
            image: this.getCardImage(carta)
          }));
        }
        return partida;
      });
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

  getCardImage(carta: any): string {
    if (!carta) return '/images/placeholder.png';
    // 1. Si es trampa/ayuda, o el ID >= 1000, usar imagen local
    if (carta.tipoCarta === 'ayuda' || carta.tipoCarta === 'trampa' || (carta.id && carta.id >= 1000)) {
      if (carta.image) {
        let finalPath = carta.image;
        if (!finalPath.startsWith('/')) {
          finalPath = '/' + finalPath;
        }
        // Si el string ya incluía 'images/' desde la BD, asegúrate de no duplicarlo
        if (!finalPath.startsWith('/images/')) {
          finalPath = '/images' + finalPath;
        }
        
        // Si falta extensión, se la agregamos por defecto
        if (!finalPath.endsWith('.png') && !finalPath.endsWith('.jpg') && !finalPath.endsWith('.webp')) {
          finalPath += '.png';
        }
        
        return finalPath;
      }
      return '/images/placeholder.png';
    }

    // 2. Si es Pokémon (ID <= 905), usar PokeAPI
    if (carta.id && typeof carta.id === 'number' && carta.id <= 905) {
      return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${carta.id}.png`;
    }
    
    return '/images/placeholder.png';
  }
}
