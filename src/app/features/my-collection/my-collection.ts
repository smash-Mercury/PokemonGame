import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PokeapiService } from '../../core/services/pokeapi';
import { GameCard } from '../../shared/models/game-card.model';
import { PokemonCard } from '../../shared/components/pokemon-card/pokemon-card';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-my-collection',
  standalone: true,
  imports: [CommonModule, PokemonCard, RouterLink],
  templateUrl: './my-collection.html',
  styleUrl: './my-collection.css'
})
export class MyCollection implements OnInit, OnDestroy {
  private pokeapi = inject(PokeapiService);
  private cdr = inject(ChangeDetectorRef);

  cards: GameCard[] = [];
  activeTab: 'todos' | 'pokemon' | 'ayuda' | 'trampa' = 'todos';
  loading = true;
  isMounted = false;

  get filteredCards(): GameCard[] {
    if (this.activeTab === 'todos') return this.cards;
    return this.cards.filter(c => (c.tipoCarta || 'pokemon') === this.activeTab);
  }

  ngOnInit() {
    this.isMounted = true;
    this.loadCollection();
  }

  ngOnDestroy() {
    this.isMounted = false;
  }

  async loadCollection() {
    this.loading = true;
    const loadedCards: GameCard[] = [];
    try {
      // Cargamos los primeros 30 Pokémon para no saturar la API
      for (let i = 1; i <= 30; i++) {
        const card = await this.pokeapi.getPokemonCard(i);
        loadedCards.push(card);
      }
      // Cargamos cartas de Ayuda y Trampa
      for (let i = 1001; i <= 1008; i++) {
        const card = await this.pokeapi.getPokemonCard(i);
        loadedCards.push(card);
      }
      if (this.isMounted) {
        this.cards = loadedCards;
      }
    } catch (e) {
      console.error('Error cargando colección', e);
    } finally {
      if (this.isMounted) {
        this.loading = false;
        this.cdr.detectChanges(); // Forzar renderizado
      }
    }
  }
}
