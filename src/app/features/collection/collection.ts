import { Component, inject, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AudioService } from '../../core/services/audio.service';

export interface FloatingPokemon {
  id: number;
  url: string;
  left: string;
  animationDuration: string;
  delay: string;
}

@Component({
  selector: 'app-collection',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './collection.html',
  styleUrl: './collection.css'
})
export class Collection implements OnInit, OnDestroy {
  private audioService = inject(AudioService);
  
  floatingPokemon: FloatingPokemon[] = [];
  intervalId: any;

  ngOnInit() {
    this.spawnInitialBatch();
    // Aumentamos la frecuencia de aparición (cada 1.5s en lugar de 3s)
    this.intervalId = setInterval(() => this.spawnSinglePokemon(), 1500);
  }

  ngOnDestroy() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
  }

  async spawnInitialBatch() {
    // Generar más Pokémon al inicio para que no empiece vacío
    for(let i = 0; i < 15; i++) {
      this.spawnSinglePokemon();
    }
  }

  async spawnSinglePokemon() {
    // Aumentar la densidad permitida a 25 en lugar de 15
    if (this.floatingPokemon.length >= 25) {
      this.floatingPokemon.shift(); // Evitar sobrecargar el DOM
    }

    // Aleatoriedad Real: Generar IDs hasta 898 (Gen 8) en lugar de solo 151
    const randomId = Math.floor(Math.random() * 898) + 1;
    
    // Generar la URL de la imagen cruda directamente sin saturar la API
    const spriteUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${randomId}.png`;
    
    this.floatingPokemon.push({
      id: Date.now() + Math.random(),
      url: spriteUrl,
      left: (Math.random() * 95) + '%', // Posición horizontal verdaderamente aleatoria
      animationDuration: (Math.random() * 15 + 10) + 's', // Entre 10s y 25s
      delay: (Math.random() * 2) + 's'
    });
  }

  isHelpModalOpen = false;

  playSfx() {
    this.audioService.playButtonSfx();
  }

  openHelpModal() {
    this.playSfx();
    this.isHelpModalOpen = true;
  }

  closeHelpModal() {
    this.playSfx();
    this.isHelpModalOpen = false;
  }
}
