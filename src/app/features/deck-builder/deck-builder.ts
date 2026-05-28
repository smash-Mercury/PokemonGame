import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PokeapiService } from '../../core/services/pokeapi';
import { SupabaseService } from '../../core/services/supabase';
import { GameCard } from '../../shared/models/game-card.model';
import { PokemonCard } from '../../shared/components/pokemon-card/pokemon-card';
import { Router, RouterLink } from '@angular/router';
import { AudioService } from '../../core/services/audio.service';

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
  selector: 'app-deck-builder',
  standalone: true,
  imports: [CommonModule, PokemonCard, RouterLink, FormsModule],
  templateUrl: './deck-builder.html',
  styleUrl: './deck-builder.css'
})
export class DeckBuilder implements OnInit, OnDestroy {
  private pokeapi = inject(PokeapiService);
  private supabase = inject(SupabaseService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private audioService = inject(AudioService);

  availableCards: GameCard[] = [];
  selectedCards: GameCard[] = [];
  loading = false;
  saving = false;
  isMounted = false;
  showSuccessModal = false;   // Controla el modal de éxito
  saveError: string | null = null; // Controla el modal de error

  readonly DECK_SIZE = 20;

  generations = GENERATIONS;
  selectedGeneration = 1; // Default to Gen 1
  currentPage = 1;
  readonly PAGE_SIZE = 50;

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.filteredAvailableCards.length / this.PAGE_SIZE));
  }

  activeTab: 'todos' | 'pokemon' | 'ayuda' | 'trampa' = 'todos';

  selectedType = 'all';

  get filteredAvailableCards(): GameCard[] {
    const unselected = this.availableCards.filter(c => !this.selectedCards.find(sc => sc.id === c.id));
    
    let filtered = unselected;
    if (this.activeTab !== 'todos') {
      filtered = filtered.filter(c => (c.tipoCarta || 'pokemon') === this.activeTab);
    }

    if (this.activeTab === 'pokemon' && this.selectedType !== 'all') {
      filtered = filtered.filter(c => {
        const pasaFiltroTipo = c.types?.some((t: string) => t.toLowerCase() === this.selectedType.toLowerCase()) ?? false;
        return pasaFiltroTipo;
      });
    }

    console.log('Filtro aplicado:', this.selectedType, '| Cartas resultantes:', filtered.length);
    return filtered;
  }

  onTypeChange() {
    this.currentPage = 1;
    this.playSfx();
  }

  playSfx() {
    this.audioService.playButtonSfx();
  }

  get availableCardsUnselected() {
    return this.filteredAvailableCards;
  }

  // Array de slots vacíos para mostrar en el UI
  get deckSlots(): (GameCard | null)[] {
    const slots: (GameCard | null)[] = [...this.selectedCards];
    while (slots.length < this.DECK_SIZE) slots.push(null);
    return slots;
  }

  ngOnInit() {
    this.isMounted = true;
    // Primero carga el pool; luego, una vez disponible, restaura el mazo guardado
    this.loadPool().then(() => this.loadSavedDeck());
  }

  ngOnDestroy() {
    this.isMounted = false;
  }

  // ─── Carga de datos ─────────────────────────────────────────────────────────

  async loadPool() {
    this.loading = true;
    const loadedCards: GameCard[] = [];
    try {
      const gen = this.generations.find(g => g.id === this.selectedGeneration) || this.generations[1];
      
      let startId = gen.start;
      let endId = gen.end;
      
      const totalPokemonInGen = endId - startId + 1;
      const apiTotalPages = Math.ceil(totalPokemonInGen / this.PAGE_SIZE);
      
      if (this.currentPage > apiTotalPages) {
        this.currentPage = 1;
      }

      const pageStartId = startId + (this.currentPage - 1) * this.PAGE_SIZE;
      const pageEndId = Math.min(pageStartId + this.PAGE_SIZE - 1, endId);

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

      if (this.activeTab !== 'pokemon') {
        for (let i = 1001; i <= 1008; i++) {
          try {
            const card = await this.pokeapi.getPokemonCard(i);
            if (this.activeTab === 'todos' || card.tipoCarta === this.activeTab) {
               loadedCards.push(card);
            }
          } catch(e) {}
        }
      }

      if (this.isMounted) {
        this.availableCards = loadedCards;
      }
    } catch (e) {
      console.error('Error cargando pool', e);
    } finally {
      if (this.isMounted) {
        this.loading = false;
        this.cdr.detectChanges();
      }
    }
  }

  async loadSavedDeck() {
    if (!this.isMounted) return;

    try {
      const user = this.supabase.client.auth;
      const { data: { session } } = await user.getSession();
      if (!session) return;

      // Buscar mazo guardado en Supabase
      const { data, error } = await this.supabase.client
        .from('mazos_guardados')
        .select('cartas')
        .eq('user_id', session.user.id)
        .maybeSingle();

      if (error) {
        console.warn('No se pudo cargar el mazo guardado:', error.message);
        return;
      }

      if (!data?.cartas || !Array.isArray(data.cartas) || data.cartas.length === 0) {
        console.log('No hay mazo guardado para este usuario.');
        return;
      }

      // Cruzar los IDs guardados con las cartas disponibles ya cargadas en el pool o buscarlas a la API
      const savedIds: number[] = data.cartas;
      const restored: GameCard[] = [];

      for (const id of savedIds) {
        let match = this.availableCards.find(c => c.id === id);
        if (!match) {
          try {
            match = await this.pokeapi.getPokemonCard(id);
          } catch(e) {
            console.error(`Error restaurando la carta ${id}`, e);
          }
        }
        if (match) {
          restored.push(match);
        }
      }

      if (this.isMounted && restored.length > 0) {
        this.selectedCards = restored;
        console.log(`Mazo restaurado: ${restored.length} cartas cargadas desde Supabase.`);
        this.cdr.detectChanges();
      }
    } catch (e) {
      console.error('Error al restaurar el mazo guardado:', e);
    }
  }

  // ─── Selección de cartas y Paginación ─────────────────────────────────────────

  onTabChange(tab: 'todos' | 'pokemon' | 'ayuda' | 'trampa') {
    this.activeTab = tab;
    this.currentPage = 1;
    this.loadPool();
  }

  onGenerationChange() {
    this.currentPage = 1;
    this.activeTab = 'pokemon';
    this.loadPool();
  }

  nextPage() {
    if (this.currentPage < this.totalPages) {
      this.currentPage++;
      this.loadPool();
    }
  }

  prevPage() {
    if (this.currentPage > 1) {
      this.currentPage--;
      this.loadPool();
    }
  }

  handleCardClick(card: GameCard) {
    if (!this.isSelected(card) && this.isDeckFull) return;
    this.playSfx();
    this.toggleSelection(card);
  }

  toggleSelection(card: GameCard) {
    const idx = this.selectedCards.findIndex(c => c.id === card.id);
    if (idx !== -1) {
      this.selectedCards.splice(idx, 1);
    } else {
      if (this.selectedCards.length < this.DECK_SIZE) {
        this.selectedCards.push(card);
      }
    }
  }

  isSelected(card: GameCard): boolean {
    return this.selectedCards.some(c => c.id === card.id);
  }

  get isDeckFull(): boolean {
    return this.selectedCards.length === this.DECK_SIZE;
  }

  // ─── Guardado ───────────────────────────────────────────────────────────────

  async saveDeck() {
    if (!this.isDeckFull) return;

    this.saving = true;
    this.saveError = null;
    const ids = this.selectedCards.map(c => c.id);

    try {
      await this.supabase.saveDeck(ids);
      if (this.isMounted) {
        this.showSuccessModal = true; // Mostrar modal personalizado
      }
    } catch (e: any) {
      console.error('Error guardando mazo', e);
      if (this.isMounted) {
        this.saveError = e.message ?? 'Error desconocido al guardar el mazo.';
      }
    } finally {
      if (this.isMounted) {
        this.saving = false;
        this.cdr.detectChanges();
      }
    }
  }

  // ─── Acciones del Modal ──────────────────────────────────────────────────────

  closeSuccessModal() {
    this.showSuccessModal = false;
    this.router.navigate(['/home']);
  }

  closeErrorModal() {
    this.saveError = null;
  }
}
