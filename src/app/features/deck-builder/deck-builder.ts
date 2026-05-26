import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PokeapiService } from '../../core/services/pokeapi';
import { SupabaseService } from '../../core/services/supabase';
import { GameCard } from '../../shared/models/game-card.model';
import { PokemonCard } from '../../shared/components/pokemon-card/pokemon-card';
import { Router, RouterLink } from '@angular/router';

@Component({
  selector: 'app-deck-builder',
  standalone: true,
  imports: [CommonModule, PokemonCard, RouterLink],
  templateUrl: './deck-builder.html',
  styleUrl: './deck-builder.css'
})
export class DeckBuilder implements OnInit, OnDestroy {
  private pokeapi = inject(PokeapiService);
  private supabase = inject(SupabaseService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  availableCards: GameCard[] = [];
  selectedCards: GameCard[] = [];
  loading = false;
  saving = false;
  isMounted = false;
  showSuccessModal = false;   // Controla el modal de éxito
  saveError: string | null = null; // Controla el modal de error

  readonly DECK_SIZE = 20;

  // 20 Pokémon de la Primera Generación distribuidos en tipos variados + 8 Cartas de Efecto
  private poolIds = [
    1, 4, 7, 25, 52,    // Bulbasaur, Charmander, Squirtle, Pikachu, Meowth
    39, 63, 92, 95, 129, // Jigglypuff, Abra, Gastly, Onix, Magikarp
    54, 58, 66, 74, 81,  // Psyduck, Growlithe, Machop, Geodude, Magnemite
    116, 131, 137, 143, 133, // Horsea, Lapras, Porygon, Snorlax, Eevee
    1001, 1002, 1003, 1004, // Magias
    1005, 1006, 1007, 1008  // Trampas
  ];

  activeTab: 'todos' | 'pokemon' | 'ayuda' | 'trampa' = 'todos';

  get filteredAvailableCards(): GameCard[] {
    const unselected = this.availableCards.filter(c => !this.selectedCards.find(sc => sc.id === c.id));
    if (this.activeTab === 'todos') return unselected;
    return unselected.filter(c => (c.tipoCarta || 'pokemon') === this.activeTab);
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
      for (const id of this.poolIds) {
        const card = await this.pokeapi.getPokemonCard(id);
        loadedCards.push(card);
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

      // Cruzar los IDs guardados con las cartas disponibles ya cargadas en el pool
      const savedIds: number[] = data.cartas;
      const restored: GameCard[] = [];

      for (const id of savedIds) {
        const match = this.availableCards.find(c => c.id === id);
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

  // ─── Selección de cartas ─────────────────────────────────────────────────────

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
