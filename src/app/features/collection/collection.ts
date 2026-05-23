import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PokeapiService } from '../../core/services/pokeapi';
import { SupabaseService } from '../../core/services/supabase';
import { PokemonCard } from '../../shared/components/pokemon-card/pokemon-card';
import { GameCard } from '../../shared/models/game-card.model';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-collection',
  standalone: true,
  imports: [CommonModule, PokemonCard, RouterLink],
  templateUrl: './collection.html',
  styleUrl: './collection.css'
})
export class Collection implements OnInit, OnDestroy {
  private pokeapi = inject(PokeapiService);
  private supabaseService = inject(SupabaseService);
  private cdr = inject(ChangeDetectorRef);
  
  cards: GameCard[] = [];
  loading = false;
  isMounted = false;
  
  private initialIds = [1, 4, 7, 25, 39, 65, 94, 133, 143, 150];

  ngOnInit() {
    this.isMounted = true;
    this.inicializarHome();
  }

  ngOnDestroy() {
    this.isMounted = false;
  }

  async inicializarHome() {
    this.loading = true;
    console.log("1. Iniciando Home (Collection)...");

    try {
      console.log("2. Obteniendo Sesión...");
      const { data: { session }, error: sessionError } = await this.supabaseService.client.auth.getSession();

      if (sessionError) {
        console.error("Error al obtener la sesión de Supabase:", sessionError);
        throw sessionError;
      }

      if (session) {
        const { error: userError } = await this.supabaseService.client.auth.getUser();
        if (userError) throw userError;
      }

      console.log("4. Iniciando descarga de cartas de la PokeAPI...");
      await this.loadCollection();
      
    } catch (error) {
      console.error("Error Crítico durante la inicialización de Home:", error);
    } finally {
      if (this.isMounted) {
        this.loading = false;
        console.log("5. Finalizando inicialización (Loading = false). Pantalla lista.");
        // FIX: Forzamos a Angular a detectar cambios, porque initSqlJs corre fuera de Angular Zone
        this.cdr.detectChanges(); 
      }
    }
  }

  async loadCollection() {
    const loadedCards: GameCard[] = [];
    for (const id of this.initialIds) {
      try {
        const card = await this.pokeapi.getPokemonCard(id);
        loadedCards.push(card);
      } catch (e) {
        console.error(`Error al cargar la carta con ID ${id}`, e);
      }
    }
    
    if (this.isMounted) {
      this.cards = loadedCards;
      console.log('Cartas a renderizar:', this.cards);
    }
  }
}
