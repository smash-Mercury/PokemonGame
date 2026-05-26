import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PokeapiService } from '../../core/services/pokeapi';
import { GameCard } from '../../shared/models/game-card.model';
import { PokemonCard } from '../../shared/components/pokemon-card/pokemon-card';
import { RouterLink } from '@angular/router';

import { FormsModule } from '@angular/forms';

const GENERATIONS = [
  { id: 0, name: 'Todas', start: 1, end: 905 },
  { id: 1, name: 'Generación 1', start: 1, end: 151 },
  { id: 2, name: 'Generación 2', start: 152, end: 251 },
  { id: 3, name: 'Generación 3', start: 252, end: 386 },
  { id: 4, name: 'Generación 4', start: 387, end: 493 },
  { id: 5, name: 'Generación 5', start: 494, end: 649 },
  { id: 6, name: 'Generación 6', start: 650, end: 721 },
  { id: 7, name: 'Generación 7', start: 722, end: 809 },
  { id: 8, name: 'Generación 8', start: 810, end: 905 }
];

@Component({
  selector: 'app-my-collection',
  standalone: true,
  imports: [CommonModule, PokemonCard, RouterLink, FormsModule],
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

  generations = GENERATIONS;
  selectedGeneration = 1; // Default to Gen 1
  currentPage = 1;
  readonly PAGE_SIZE = 50;
  totalPages = 1;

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
      const gen = this.generations.find(g => g.id === this.selectedGeneration) || this.generations[1];
      
      let startId = gen.start;
      let endId = gen.end;
      
      const totalPokemonInGen = endId - startId + 1;
      this.totalPages = Math.ceil(totalPokemonInGen / this.PAGE_SIZE);
      
      if (this.currentPage > this.totalPages) {
        this.currentPage = 1;
      }

      const pageStartId = startId + (this.currentPage - 1) * this.PAGE_SIZE;
      const pageEndId = Math.min(pageStartId + this.PAGE_SIZE - 1, endId);

      // Cargar Pokemon de la página actual
      const promises = [];
      for (let i = pageStartId; i <= pageEndId; i++) {
        promises.push(this.pokeapi.getPokemonCard(i));
      }
      
      const results = await Promise.allSettled(promises);
      for (const res of results) {
        if (res.status === 'fulfilled') {
          loadedCards.push(res.value);
        }
      }

      // Si estamos en 'todos', o 'ayuda'/'trampa', añadimos las cartas estáticas
      if (this.activeTab !== 'pokemon') {
        for (let i = 1001; i <= 1008; i++) {
          try {
            const card = await this.pokeapi.getPokemonCard(i);
            // Filtramos las estáticas según la pestaña activa si no es 'todos'
            if (this.activeTab === 'todos' || card.tipoCarta === this.activeTab) {
               loadedCards.push(card);
            }
          } catch(e) {}
        }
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

  onTabChange(tab: 'todos' | 'pokemon' | 'ayuda' | 'trampa') {
    this.activeTab = tab;
    this.currentPage = 1; // Resetear página al cambiar pestaña
    this.loadCollection();
  }

  onGenerationChange() {
    this.currentPage = 1;
    this.activeTab = 'pokemon'; // Forzar vista de pokemon al filtrar
    this.loadCollection();
  }

  nextPage() {
    if (this.currentPage < this.totalPages) {
      this.currentPage++;
      this.loadCollection();
    }
  }

  prevPage() {
    if (this.currentPage > 1) {
      this.currentPage--;
      this.loadCollection();
    }
  }
}
