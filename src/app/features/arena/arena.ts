import { Component, OnInit, OnDestroy, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { BattleService } from '../../core/services/battle.service';
import { AiService } from '../../core/services/ai.service';
import { SupabaseService } from '../../core/services/supabase';
import { BattleState, BattleCard, TurnPhase } from '../../shared/models/battle.model';
import { PokemonCard } from '../../shared/components/pokemon-card/pokemon-card';
import { PokeapiService } from '../../core/services/pokeapi';

@Component({
  selector: 'app-arena',
  standalone: true,
  imports: [CommonModule, PokemonCard, RouterLink],
  templateUrl: './arena.html',
  styleUrl: './arena.css'
})
export class Arena implements OnInit, OnDestroy {
  public battleService = inject(BattleService);
  private pokeapi    = inject(PokeapiService);
  private aiService  = inject(AiService);
  private supabase   = inject(SupabaseService);
  private router     = inject(Router);
  private cdr        = inject(ChangeDetectorRef);

  public state!: BattleState;
  public loading = true;
  public loadError: string | null = null;
  public selectedAttackerIndex: number | null = null;

  // IDs del pool de la IA (Gen 1, diferente al del jugador)
  private aiPoolIds = [150, 143, 133, 39, 65, 94, 6, 9, 3, 131, 59, 149];

  get isAiTurn(): boolean {
    return this.state?.currentTurn === 'player2' && !this.state?.isGameOver;
  }

  async ngOnInit() {
    console.log('1. Entrando a Batalla...');
    this.loading = true;
    this.loadError = null;

    this.battleService.state$.subscribe(state => {
      this.state = state;
      this.cdr.detectChanges();
    });

    try {
      // ── PASO 2: Obtener sesión ────────────────────────────────────────────
      console.log('2. Obteniendo sesión del jugador...');
      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session) {
        this.loadError = 'Debes iniciar sesión para jugar.';
        return;
      }

      // ── PASO 3: Leer mazo guardado desde Supabase ─────────────────────────
      console.log('3. Obteniendo mazo del jugador desde Supabase...');
      const { data: mazoData, error: mazoError } = await this.supabase.client
        .from('mazos_guardados')
        .select('cartas')
        .eq('user_id', session.user.id)
        .maybeSingle();

      if (mazoError) {
        console.error('3. Error al leer mazo:', mazoError.message);
        this.loadError = 'Error al leer tu mazo de Supabase.';
        return;
      }

      const savedIds: number[] = mazoData?.cartas ?? [];
      if (savedIds.length === 0) {
        console.warn('3. El jugador no tiene mazo guardado.');
        this.loadError = 'Debes armar tu mazo antes de combatir.';
        return;
      }
      console.log(`3. Mazo cargado: ${savedIds.length} cartas.`);

      // ── PASO 4: Fetch de cartas desde PokeAPI ─────────────────────────────
      console.log('4. Obteniendo cartas desde PokeAPI...');

      // Solo usar los primeros 5 IDs del mazo guardado para la batalla
      const playerIds = savedIds.slice(0, 5);
      // Seleccionar 5 IDs aleatorios distintos del pool de la IA
      const aiIds = this.pickRandom(this.aiPoolIds, 5);

      const [playerDeck, enemyDeck] = await Promise.all([
        Promise.all(playerIds.map((id: number) => this.pokeapi.getPokemonCard(id))),
        Promise.all(aiIds.map((id: number) => this.pokeapi.getPokemonCard(id)))
      ]);

      console.log('4. Cartas obtenidas. Iniciando juego...');
      this.battleService.startGame(playerDeck, enemyDeck);
      console.log('5. ¡Partida iniciada!');

    } catch (e: any) {
      console.error('Error crítico durante la inicialización de la Arena:', e);
      this.loadError = 'Ocurrió un error inesperado. Intenta de nuevo.';
    } finally {
      this.loading = false;
      // Activar la IA siempre al final, independientemente del resultado
      this.aiService.startListening();
      this.cdr.detectChanges();
      console.log('6. Carga finalizada. loading = false.');
    }
  }

  ngOnDestroy() {
    this.aiService.stopListening();
  }

  // ─── Controles del Jugador ────────────────────────────────────────────────────

  nextPhase() {
    if (this.isAiTurn) return; // Bloquear si es turno de la IA
    this.selectedAttackerIndex = null;
    this.battleService.nextPhase();
  }

  selectAttacker(index: number, card: BattleCard | null) {
    if (this.isAiTurn) return;
    if (this.state.turnPhase !== 'BATTLE_PHASE') return;
    if (!card || !card.isAlive) return;
    this.selectedAttackerIndex = index;
  }

  selectDefender(index: number, card: BattleCard | null) {
    if (this.isAiTurn) return;
    if (this.state.turnPhase !== 'BATTLE_PHASE') return;
    if (this.selectedAttackerIndex === null) return;
    if (!card || !card.isAlive) return;

    this.battleService.executeAttack(this.selectedAttackerIndex, index);
    this.selectedAttackerIndex = null;
  }

  // ─── Utilidades de UI ─────────────────────────────────────────────────────────

  getPhaseName(phase: TurnPhase): string {
    const names: Record<TurnPhase, string> = {
      'DRAW_PHASE':   'Fase de Robo',
      'MAIN_PHASE':   'Fase Principal',
      'BATTLE_PHASE': 'Fase de Batalla',
      'END_PHASE':    'Fase Final'
    };
    return names[phase] ?? phase;
  }

  getHpPercentage(card: BattleCard): number {
    return Math.max(0, (card.currentHp / card.hp) * 100);
  }

  getHpColor(percentage: number): string {
    if (percentage > 50) return '#00ff00';
    if (percentage > 20) return '#ffe600';
    return '#ff004d';
  }

  /** Selecciona n elementos al azar de un array */
  private pickRandom<T>(arr: T[], n: number): T[] {
    const shuffled = [...arr].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, n);
  }
}

