import { Component, OnInit, OnDestroy, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { BattleService } from '../../core/services/battle.service';
import { AiService } from '../../core/services/ai.service';
import { SupabaseService } from '../../core/services/supabase';
import { BattleState, BattleCard, TurnPhase } from '../../shared/models/battle.model';
import { PokemonCard } from '../../shared/components/pokemon-card/pokemon-card';
import { PokeapiService } from '../../core/services/pokeapi';
import { GameCard } from '../../shared/models/game-card.model';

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

  // ── Estado de carga ─────────────────────────────────────────────────────────
  public state!: BattleState;
  public loading = true;
  public loadError: string | null = null;

  // ── Estado de la Mano del jugador ────────────────────────────────────────────
  public playerHand: GameCard[] = [];
  public selectedHandIndex: number | null = null;

  // ── Estado del sorteo ────────────────────────────────────────────────────────
  public showCoinFlip = false;
  public coinFlipping = false;
  public coinResult: 'player' | 'ai' | null = null;
  public coinResultText = '';

  // ── Estado de ataque ─────────────────────────────────────────────────────────
  public selectedAttackerIndex: number | null = null;

  // ── Animación e Invocación ───────────────────────────────────────────────────
  public summoningCardIndex: number | null = null; // índice en la mano que está volando
  public animatingSlot: { row: 'vanguard' | 'rearguard', index: number } | null = null;
  public pendingSummon: { row: 'vanguard' | 'rearguard', index: number, card: GameCard } | null = null;
  public pendingPositionChange: { row: 'vanguard' | 'rearguard', index: number, card: BattleCard } | null = null;

  // IDs del pool de la IA (Gen 1 y 2, 15 opciones)
  private aiPoolIds = [150, 143, 133, 39, 65, 94, 6, 9, 3, 131, 59, 149, 248, 130, 197];

  // ── Getters ──────────────────────────────────────────────────────────────────

  get isAiTurn(): boolean {
    return this.state?.currentTurn === 'player2' && !this.state?.isGameOver;
  }

  get isMainPhase(): boolean {
    return this.state?.turnPhase === 'MAIN_PHASE' && !this.isAiTurn;
  }

  // ── Ciclo de vida ────────────────────────────────────────────────────────────

  async ngOnInit() {
    console.log('1. Entrando a Batalla...');
    this.loading = true;
    this.loadError = null;

    this.battleService.state$.subscribe(state => {
      this.state = state;
      this.cdr.detectChanges();
    });

    try {
      console.log('2. Obteniendo sesión del jugador...');
      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session) {
        this.loadError = 'Debes iniciar sesión para jugar.';
        return;
      }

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

      // ── PASO 4: Fetch de las 15 cartas desde PokeAPI ──────────────────────
      console.log('4. Obteniendo cartas desde PokeAPI...');

      // Usar todas las cartas del mazo (hasta 15)
      const playerIds = savedIds.slice(0, 15);
      // IA: 15 cartas aleatorias del pool
      const aiIds = this.pickRandom(this.aiPoolIds, 15);

      const [playerDeck, enemyDeck] = await Promise.all([
        Promise.all(playerIds.map((id: number) => this.pokeapi.getPokemonCard(id))),
        Promise.all(aiIds.map((id: number) => this.pokeapi.getPokemonCard(id)))
      ]);

      console.log('4. Cartas obtenidas. Iniciando juego...');
      this.battleService.startGame(playerDeck, enemyDeck);
      console.log('5. ¡Partida iniciada!');

      // Repartir mano inicial: 5 cartas al jugador (quedan 10 en mazo)
      this.drawInitialHand(5);
      console.log(`5b. Mano repartida: ${this.playerHand.length} cartas. Mazo restante: ${this.battleService.currentState.player1.deck.length}.`);

      // Mostrar modal de sorteo
      this.showCoinFlip = true;

    } catch (e: any) {
      console.error('Error crítico durante la inicialización de la Arena:', e);
      this.loadError = 'Ocurrió un error inesperado. Intenta de nuevo.';
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
      console.log('6. Carga finalizada. loading = false.');
    }
  }

  ngOnDestroy() {
    this.aiService.stopListening();
  }

  // ── Sorteo de turno ──────────────────────────────────────────────────────────

  startCoinFlip() {
    this.coinFlipping = true;
    this.coinResult = null;

    // Animación de moneda (2.5 segundos)
    setTimeout(() => {
      const playerGoesFirst = Math.random() < 0.5;
      this.coinResult = playerGoesFirst ? 'player' : 'ai';
      this.coinResultText = playerGoesFirst ? '¡TÚ EMPIEZAS!' : 'RIVAL EMPIEZA';
      this.coinFlipping = false;
      this.cdr.detectChanges();

      // Cerrar modal 2 segundos después de mostrar el resultado
      setTimeout(() => {
        this.showCoinFlip = false;
        // Si la IA empieza, override el estado
        if (!playerGoesFirst) {
          this.battleService.setFirstTurn('player2');
        }
        // Activar la IA
        this.aiService.startListening();
        this.cdr.detectChanges();
      }, 2000);
    }, 2500);
  }

  // ── Mano del jugador ─────────────────────────────────────────────────────────

  /** Roba `n` cartas del mazo del player1 a la mano del jugador local */
  drawInitialHand(n: number) {
    const state = this.battleService.currentState;
    const deck = state.player1.deck;
    const drawn = deck.splice(0, n);
    this.playerHand = drawn;
    // Actualizar estado
    this.battleService.updateDeck('player1', deck);
    this.cdr.detectChanges();
  }

  /** Robar una carta en la Fase de Robo */
  drawOneCard() {
    if (this.isAiTurn) return;
    const state = this.battleService.currentState;
    const deck = state.player1.deck;
    if (deck.length === 0) return;
    const [drawn] = deck.splice(0, 1);
    this.playerHand = [...this.playerHand, drawn];
    this.battleService.updateDeck('player1', deck);
    this.cdr.detectChanges();
  }

  /** Seleccionar una carta de la mano */
  selectHandCard(index: number) {
    if (!this.isMainPhase) return;
    this.selectedHandIndex = this.selectedHandIndex === index ? null : index;
  }

  /** Invocar carta de la mano al tablero */
  summonCard(row: 'vanguard' | 'rearguard', slotIndex: number) {
    if (this.selectedHandIndex === null) return;
    if (!this.isMainPhase) return;

    const state = this.battleService.currentState;
    // Verificar que el slot esté vacío
    if (state.player1[row][slotIndex] !== null) return;

    const card = this.playerHand[this.selectedHandIndex];

    // En lugar de colocarla inmediatamente, abrimos el menú de posición
    this.pendingSummon = { row, index: slotIndex, card };
  }

  cancelSummon() {
    this.pendingSummon = null;
    this.selectedHandIndex = null;
  }

  confirmSummon(position: 'ataque' | 'defensa') {
    if (!this.pendingSummon || this.selectedHandIndex === null) return;

    const { row, index, card } = this.pendingSummon;
    
    // Animación: marcar la carta volando
    this.summoningCardIndex = this.selectedHandIndex;
    this.animatingSlot = { row, index };
    this.pendingSummon = null; // Cerramos modal

    setTimeout(() => {
      // Quitar de la mano
      this.playerHand = this.playerHand.filter((_, i) => i !== this.selectedHandIndex);
      // Colocar en el tablero vía BattleService
      this.battleService.placeCardOnBoard('player1', row, index, card, position);
      this.selectedHandIndex = null;
      this.summoningCardIndex = null;
      this.animatingSlot = null;
      this.cdr.detectChanges();
    }, 400);
  }

  // ── Controles de Fase ────────────────────────────────────────────────────────

  nextPhase() {
    if (this.isAiTurn) return;
    // En fase de robo, robar automáticamente una carta
    if (this.state.turnPhase === 'DRAW_PHASE') {
      this.drawOneCard();
    }
    this.selectedAttackerIndex = null;
    this.selectedHandIndex = null;
    this.battleService.nextPhase();
  }

  // ── Acciones sobre cartas en el tablero ──────────────────────────────────────

  onCardClick(row: 'vanguard' | 'rearguard', index: number, card: BattleCard | null) {
    if (this.isAiTurn) return;

    if (!card) {
      this.summonCard(row, index);
      return;
    }

    if (this.state.turnPhase === 'MAIN_PHASE') {
      this.requestPositionChange(row, index, card);
    } else if (this.state.turnPhase === 'BATTLE_PHASE') {
      if (row === 'vanguard') {
        this.selectAttacker(index, card);
      }
    }
  }

  requestPositionChange(row: 'vanguard' | 'rearguard', index: number, card: BattleCard) {
    if (card.turnSummoned === this.state.turnNumber) return; // No el mismo turno
    if (card.hasChangedPosition) return; // 1 vez por turno
    
    this.pendingPositionChange = { row, index, card };
  }

  cancelPositionChange() {
    this.pendingPositionChange = null;
  }

  confirmPositionChange(newPosition: 'ataque' | 'defensa') {
    if (!this.pendingPositionChange) return;
    const { row, index } = this.pendingPositionChange;
    this.battleService.changeBattlePosition('player1', row, index, newPosition);
    this.pendingPositionChange = null;
  }

  // ── Combate ──────────────────────────────────────────────────────────────────

  selectAttacker(index: number, card: BattleCard | null) {
    if (this.isAiTurn) return;
    if (this.state.turnPhase !== 'BATTLE_PHASE') return;
    if (!card || !card.isAlive) return;
    
    // Bloqueos de ataque
    if (card.hasAttacked) return;
    if (card.battlePosition === 'defensa') return;

    this.selectedHandIndex = null; // Cancelar selección de mano
    this.selectedAttackerIndex = this.selectedAttackerIndex === index ? null : index;
  }

  selectDefender(index: number, card: BattleCard | null) {
    if (this.isAiTurn) return;
    if (this.state.turnPhase !== 'BATTLE_PHASE') return;
    if (this.selectedAttackerIndex === null) return;
    if (!card || !card.isAlive) return;

    this.battleService.executeAttack(this.selectedAttackerIndex, index);
    this.selectedAttackerIndex = null;
  }

  // ── Utilidades de UI ─────────────────────────────────────────────────────────

  getPhaseName(phase: TurnPhase): string {
    const names: Record<TurnPhase, string> = {
      'DRAW_PHASE':   'Fase de Robo',
      'MAIN_PHASE':   'Fase Principal',
      'BATTLE_PHASE': 'Fase de Batalla',
      'END_PHASE':    'Fase Final'
    };
    return names[phase] ?? phase;
  }

  /** ¿El rival tiene cartas vivas en su vanguardia? */
  hasEnemyDefenders(): boolean {
    return this.state?.player2?.vanguard?.some(c => c !== null && c.isAlive) ?? false;
  }

  /** El jugador ataca directamente a los LP del rival */
  directAttack() {
    if (this.isAiTurn) return;
    if (this.state.turnPhase !== 'BATTLE_PHASE') return;
    if (this.selectedAttackerIndex === null) return;
    if (this.hasEnemyDefenders()) return; // Solo si no hay bloqueadores
    
    const attacker = this.state.player1.vanguard[this.selectedAttackerIndex];
    if (!attacker || attacker.hasAttacked || attacker.battlePosition === 'defensa') return;

    this.battleService.executeAttack(this.selectedAttackerIndex, 'direct', 'player1');
    this.selectedAttackerIndex = null;
  }

  /** Estilo de abanico para la mano */
  getHandCardStyle(index: number, total: number) {
    if (total <= 1) return {};
    
    const maxAngle = 20; // Rotación máxima en los extremos
    const yOffset = 15; // Desplazamiento Y para simular arco
    
    // Rango de -1 a 1 donde 0 es el centro
    const normalizedIndex = (index / (total - 1)) * 2 - 1;
    
    const angle = normalizedIndex * maxAngle;
    // Parábola para el desplazamiento Y (más bajo en los extremos, más alto en el centro)
    const translateY = Math.abs(normalizedIndex) * yOffset;
    
    return {
      'transform': `rotate(${angle}deg) translateY(${translateY}px) scale(0.38)`,
      'z-index': index
    };
  }

  getHpPercentage(card: BattleCard): number {
    return Math.max(0, (card.currentHp / card.hp) * 100);
  }

  getHpColor(percentage: number): string {
    if (percentage >= 75) return '#00ff00';
    if (percentage >= 40) return '#ffff00';
    return '#ff0000';
  }

  /** ¿El slot vacío es un objetivo válido para invocar? */
  isValidSummonTarget(row: 'vanguard' | 'rearguard', index: number): boolean {
    if (this.selectedHandIndex === null) return false;
    if (!this.isMainPhase) return false;
    return this.state?.player1[row][index] === null;
  }

  private pickRandom<T>(arr: T[], n: number): T[] {
    const shuffled = [...arr].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, n);
  }
}
