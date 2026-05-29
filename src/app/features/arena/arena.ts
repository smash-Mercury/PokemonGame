import { Component, OnInit, OnDestroy, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { BattleService } from '../../core/services/battle.service';
import { AiService } from '../../core/services/ai.service';
import { SupabaseService } from '../../core/services/supabase';
import { BattleState, BattleCard, TurnPhase } from '../../shared/models/battle.model';
import { PokemonCard } from '../../shared/components/pokemon-card/pokemon-card';
import { PokeapiService } from '../../core/services/pokeapi';
import { HistoryService } from '../../core/services/history.service';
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
  private historyService = inject(HistoryService);
  private router     = inject(Router);
  private cdr        = inject(ChangeDetectorRef);

  private hasSavedResult = false;

  // ── Estado de carga ─────────────────────────────────────────────────────────
  public state!: BattleState;
  public loading = true;
  public loadError: string | null = null;
  private originalPlayerDeck: GameCard[] = [];
  private originalEnemyDeck: GameCard[] = [];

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
  public activatedMagicMessage: string | null = null;
  public summoningCardIndex: number | null = null; // índice en la mano que está volando
  public animatingSlot: { row: 'vanguard' | 'rearguard', index: number } | null = null;
  public pendingSummon: { row: 'vanguard' | 'rearguard', index: number, card: GameCard } | null = null;
  public pendingPositionChange: { row: 'vanguard' | 'rearguard', index: number, card: BattleCard } | null = null;
  public pendingRowMovement: { sourceIndex: number, card: BattleCard } | null = null;
  public pendingBuffSelection = false;
  public pendingEnemyReturnSelection = false;
  public pendingHealSelection = false;
  
  public isSurrenderModalOpen = false;

  public activeFeedbacks: { id: number, text: string, color: string, targetPlayer: string, targetRow: string, targetIndex: number }[] = [];
  private feedbackIdCounter = 0;

  // ── Nombres de Jugadores ────────────────────────────────────────────────────
  public playerName: string = 'Jugador';
  public rivalName: string = 'Rival';

  // IDs del pool de la IA (Gen 1 y 2 + Magias/Trampas, 20 opciones)
  private aiPoolIds = [
    150, 143, 133, 39, 65, 
    94, 6, 9, 3, 131, 
    59, 149, 248, 130, 197,
    1001, 1002, 1005, 1008, 1003
  ];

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

      // Cuando la partida termina, guardamos el resultado
      if (this.state.isGameOver && !this.hasSavedResult) {
        this.saveMatchResult();
      }
    });

    this.battleService.damageFeedback$.subscribe(feedback => {
      let text = '';
      if (feedback.multiplier > 1) text = `¡Súper Efectivo! (x${feedback.multiplier})`;
      else if (feedback.multiplier === 0) text = `¡No tiene efecto! (Daño 0)`;
      else if (feedback.multiplier < 1) text = `Poco Efectivo... (x${feedback.multiplier})`;

      const newFeedback = {
        id: this.feedbackIdCounter++,
        text,
        color: this.getTypeColor(feedback.attackType),
        targetPlayer: feedback.targetPlayer,
        targetRow: feedback.targetRow,
        targetIndex: feedback.targetIndex
      };

      this.activeFeedbacks.push(newFeedback);
      this.cdr.detectChanges();

      setTimeout(() => {
        this.activeFeedbacks = this.activeFeedbacks.filter(fb => fb.id !== newFeedback.id);
        this.cdr.detectChanges();
      }, 2000);
    });

    try {
      console.log('2. Obteniendo sesión del jugador...');
      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session) {
        this.loadError = 'Debes iniciar sesión para jugar.';
        return;
      }
      
      // Obtener el nombre del jugador (prioriza username, luego email, luego 'Jugador')
      this.playerName = session.user.user_metadata?.['username'] || session.user.email?.split('@')[0] || 'Jugador';
      
      // Asignar nombre del rival (En PvE siempre será la IA)
      this.rivalName = 'IARival';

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

      // Usar todas las cartas del mazo (hasta 20)
      const playerIds = savedIds.slice(0, 20);
      // IA: 20 cartas aleatorias del pool
      const aiIds = this.pickRandom(this.aiPoolIds, 20);

      // GUARDIA: Verificación de arreglos
      if (!playerIds.length || !aiIds.length) {
        throw new Error('No hay suficientes cartas para iniciar la batalla.');
      }

      // Sincronización Estricta de Promesas
      const [playerDeck, enemyDeck] = await Promise.all([
        Promise.all(playerIds.map((id: number) => this.pokeapi.getPokemonCard(id))),
        Promise.all(aiIds.map((id: number) => this.pokeapi.getPokemonCard(id)))
      ]);

      // GUARDIA 2: Verificación de resultados hidratados
      if (!playerDeck || playerDeck.length === 0 || !enemyDeck || enemyDeck.length === 0) {
        throw new Error('Error crítico: Las cartas no pudieron resolverse desde la PokeAPI.');
      }

      // Hacemos un Deep Copy para el historial, así evitamos que los objetos muten durante la partida
      this.originalPlayerDeck = structuredClone(playerDeck);
      this.originalEnemyDeck = structuredClone(enemyDeck);

      console.log('4. Cartas obtenidas. Iniciando juego...');
      this.battleService.startGame(playerDeck, enemyDeck);
      console.log('5. ¡Partida iniciada!');

      // Repartir mano inicial: 5 cartas al jugador (quedan 15 en mazo)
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
    this.battleService.resetGame(); // Limpieza del estado al salir
  }

  // ── Historial de Partidas ────────────────────────────────────────────────────
  private async saveMatchResult() {
    this.hasSavedResult = true;
    try {
      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session) return;
      
      const resultado = this.state.winner === 'player1' ? 'Victoria' : 'Derrota';
      // Por ahora siempre es IA en este modo
      const tipoPartida = 'IA'; 
      const oponenteName = this.rivalName; // 'IARival'

      await this.historyService.guardarResultadoPartida({
        partida_id: crypto.randomUUID(), // Generamos un ID único para la partida
        user_id: session.user.id,
        tipo_partida: tipoPartida,
        oponente: oponenteName,
        resultado: resultado,
        cartas_utilizadas: this.originalPlayerDeck, // Pasamos el mazo original de 20 cartas
        cartas_oponente: this.originalEnemyDeck
      });
    } catch (e) {
      console.error('Error procesando el guardado de la partida:', e);
    }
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
    
    const card = this.playerHand[index];
    if (card.tipoCarta === 'ayuda') {
      this.activateMagicCard(index, card);
      return;
    }

    this.selectedHandIndex = this.selectedHandIndex === index ? null : index;
  }

  activateMagicCard(index: number, card: GameCard) {
    const state = this.battleService.currentState;
    
    // Si la magia requiere selección interactiva, no descartamos hasta terminar
    if (card.efectoId === 'ataque_x') {
      this.pendingBuffSelection = true;
      this.activatedMagicMessage = `Selecciona uno de tus Pokémon\npara aumentar su ATK`;
      this.selectedHandIndex = index; // Mantenemos la magia seleccionada
      return;
    }
    
    if (card.efectoId === 'cuerda_huida') {
      this.pendingEnemyReturnSelection = true;
      this.activatedMagicMessage = `Selecciona un Pokémon Rival\npara devolverlo a su mano`;
      this.selectedHandIndex = index;
      return;
    }

    if (card.efectoId === 'pocion_maxima') {
      this.pendingHealSelection = true;
      this.activatedMagicMessage = `Selecciona un Pokémon aliado\npara restaurar sus Puntos de Vida`;
      this.selectedHandIndex = index;
      return;
    }

    // Descartar de la mano si no es interactiva o ya terminó su interactividad
    this.playerHand = this.playerHand.filter((_, i) => i !== index);
    
    // Efectos Automáticos
    if (card.efectoId === 'investigacion_oak') {
      this.drawOneCard();
      setTimeout(() => this.drawOneCard(), 500); // Pequeño delay visual
    }

    // Mostrar mensaje
    this.activatedMagicMessage = `¡${card.name.toUpperCase()} ACTIVADA!\n${card.efectoTexto || ''}`;
    console.log(`Efecto de Ayuda Activado [${card.name}]:`, card.efectoTexto);
    
    setTimeout(() => {
      this.activatedMagicMessage = null;
      this.cdr.detectChanges();
    }, 2500);
    this.cdr.detectChanges();
  }

  finishInteractiveMagic() {
    if (this.selectedHandIndex === null) return;
    const card = this.playerHand[this.selectedHandIndex];
    this.playerHand = this.playerHand.filter((_, i) => i !== this.selectedHandIndex);
    
    this.pendingBuffSelection = false;
    this.pendingEnemyReturnSelection = false;
    this.pendingHealSelection = false;
    this.selectedHandIndex = null;
    
    this.activatedMagicMessage = `¡${card.name.toUpperCase()} ACTIVADA!\nEfecto resuelto.`;
    setTimeout(() => {
      this.activatedMagicMessage = null;
      this.cdr.detectChanges();
    }, 2000);
    this.cdr.detectChanges();
  }

  summonCard(row: 'vanguard' | 'rearguard', slotIndex: number) {
    if (this.selectedHandIndex === null) return;
    if (!this.isMainPhase) return;

    const state = this.battleService.currentState;
    // Verificar que el slot esté vacío
    if (state.player1[row][slotIndex] !== null) return;

    const card = this.playerHand[this.selectedHandIndex];
    
    // Bloqueo lógico: Trampas solo en retaguardia
    if (card.tipoCarta === 'trampa' && row === 'vanguard') {
      console.warn("Las trampas solo se pueden colocar en la retaguardia.");
      return;
    }

    if (card.tipoCarta === 'trampa') {
      // Animación de invocar trampa
      this.summoningCardIndex = this.selectedHandIndex;
      this.animatingSlot = { row, index: slotIndex };
      
      setTimeout(() => {
        // Colocar boca abajo
        this.battleService.placeCardOnBoard('player1', row, slotIndex, card, 'defensa');
        const state = this.battleService.currentState;
        const bCard = state.player1[row][slotIndex];
        if (bCard) bCard.bocaAbajo = true;

        this.playerHand = this.playerHand.filter((_, i) => i !== this.selectedHandIndex);
        this.selectedHandIndex = null;
        this.summoningCardIndex = null;
        this.animatingSlot = null;
        this.cdr.detectChanges();
      }, 400);
      return;
    }

    // En lugar de colocarla inmediatamente, abrimos el menú de posición para Pokemon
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

  handleRegresarMenu() {
    this.router.navigate(['/home']);
  }

  handleVolverAJugar() {
    // 1. Ocultar modal e iniciar reinicio
    this.state.isGameOver = false; // Solo visual antes de reiniciar
    
    // 2. Restaurar y mezclar vía startGame, limpia tablero y cementerios y LP
    this.battleService.startGame([...this.originalPlayerDeck], [...this.originalEnemyDeck]);
    
    // 3. Limpiar estado de UI
    this.playerHand = [];
    this.selectedHandIndex = null;
    this.selectedAttackerIndex = null;
    this.pendingSummon = null;
    this.pendingPositionChange = null;
    this.pendingRowMovement = null;
    this.pendingBuffSelection = false;
    this.pendingEnemyReturnSelection = false;
    this.pendingHealSelection = false;
    this.coinResult = null;
    this.coinResultText = '';
    this.coinFlipping = false;

    // 4. Repartir 5 cartas
    this.drawInitialHand(5);

    // 5. Lanzar modal de moneda nuevamente
    this.showCoinFlip = true;
    this.cdr.detectChanges();
  }

  // ── Acciones sobre cartas en el tablero ──────────────────────────────────────

  onCardClick(row: 'vanguard' | 'rearguard', index: number, card: BattleCard | null) {
    if (this.isAiTurn) return;

    if (!card) {
      if (this.pendingRowMovement && row === 'vanguard') {
        this.executeRowMovement(index);
        return;
      }
      if (!this.pendingBuffSelection && !this.pendingEnemyReturnSelection && !this.pendingHealSelection) {
        this.summonCard(row, index);
      }
      return;
    }

    if (this.pendingRowMovement) {
      this.pendingRowMovement = null; // Cancelar movimiento si se hace clic en otra carta
    }

    if (this.pendingHealSelection) {
      if (card.hp !== undefined) {
        try {
          card.currentHp = Math.min((card.currentHp ?? 0) + 400, card.hp);
        } finally {
          this.finishInteractiveMagic();
          this.cdr.detectChanges();
        }
      }
      return;
    }

    if (this.pendingBuffSelection) {
      if (card.attack !== undefined) {
        try {
          card.attack += 300;
          card.temporaryAttackBuff += 300;
        } finally {
          this.finishInteractiveMagic();
          this.cdr.detectChanges();
        }
      }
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

  initiateRowMovement() {
    if (!this.pendingPositionChange) return;
    this.pendingRowMovement = {
      sourceIndex: this.pendingPositionChange.index,
      card: this.pendingPositionChange.card
    };
    this.pendingPositionChange = null;
  }

  isValidRowMovementTarget(row: 'vanguard' | 'rearguard', index: number): boolean {
    if (!this.pendingRowMovement) return false;
    return row === 'vanguard' && this.state?.player1[row][index] === null;
  }

  isVanguardFull(): boolean {
    return this.state?.player1.vanguard.every(slot => slot !== null) ?? false;
  }

  executeRowMovement(targetIndex: number) {
    if (!this.pendingRowMovement || !this.state) return;
    const { sourceIndex, card } = this.pendingRowMovement;
    
    // Mover carta en el estado
    this.state.player1.vanguard[targetIndex] = card;
    this.state.player1.rearguard[sourceIndex] = null;
    
    card.hasChangedPosition = true; // Usa su límite por turno
    this.pendingRowMovement = null;
    this.battleService['battleState'].next({ ...this.state });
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

  selectDefender(index: number, card: BattleCard | null, row: 'vanguard' | 'rearguard' = 'vanguard') {
    if (this.isAiTurn) return;
    
    if (this.pendingEnemyReturnSelection) {
      if (!card || !card.isAlive) return;
      const state = this.battleService.currentState;
      // Convertimos la BattleCard de vuelta a GameCard perdiendo sus estados temporales
      const originalCard: GameCard = { ...card };
      delete (originalCard as any).currentHp;
      delete (originalCard as any).isAlive;
      delete (originalCard as any).battlePosition;
      delete (originalCard as any).hasAttacked;
      delete (originalCard as any).turnSummoned;
      delete (originalCard as any).hasChangedPosition;
      delete (originalCard as any).bocaAbajo;
      delete (originalCard as any).baseAttack;
      delete (originalCard as any).temporaryAttackBuff;

      state.player2[row][index] = null;
      state.player2.hand.push(originalCard);
      
      this.finishInteractiveMagic();
      return;
    }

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

  /** ¿El slot vacío es un objetivo inválido por reglas (ej. Trampa en Vanguardia)? */
  isInvalidSummonTarget(row: 'vanguard' | 'rearguard', index: number): boolean {
    if (this.selectedHandIndex === null) return false;
    const card = this.playerHand[this.selectedHandIndex];
    if (!card) return false;
    if (card.tipoCarta === 'trampa' && row === 'vanguard') return true;
    return false;
  }

  /** ¿El slot vacío es un objetivo válido para invocar? */
  isValidSummonTarget(row: 'vanguard' | 'rearguard', index: number): boolean {
    if (this.selectedHandIndex === null) return false;
    if (this.pendingBuffSelection || this.pendingEnemyReturnSelection || this.pendingHealSelection) return false;
    if (!this.isMainPhase) return false;
    const card = this.playerHand[this.selectedHandIndex];
    if (!card) return false; // Prevención de TypeError
    if (card.tipoCarta === 'ayuda') return false;
    if (card.tipoCarta === 'trampa' && row !== 'rearguard') return false;
    return this.state?.player1[row][index] === null;
  }

  private pickRandom<T>(arr: T[], n: number): T[] {
    const shuffled = [...arr].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, n);
  }

  getTypeColor(type: string): string {
    const colors: Record<string, string> = {
      normal: '#A8A878',
      fire: '#F08030',
      water: '#6890F0',
      grass: '#78C850',
      electric: '#F8D030',
      ice: '#98D8D8',
      fighting: '#C03028',
      poison: '#A040A0',
      ground: '#E0C068',
      flying: '#A890F0',
      psychic: '#F85888',
      bug: '#A8B820',
      rock: '#B8A038',
      ghost: '#705898',
      dragon: '#7038F8',
      dark: '#705848',
      steel: '#B8B8D0',
      fairy: '#EE99AC'
    };
    return colors[type.toLowerCase()] || '#ffffff';
  }

  getFeedback(player: string, row: string, index: number) {
    return this.activeFeedbacks.find(fb => fb.targetPlayer === player && fb.targetRow === row && fb.targetIndex === index);
  }

  // ── Rendición ────────────────────────────────────────────────────────────────
  openSurrenderModal() {
    this.isSurrenderModalOpen = true;
  }

  cancelSurrender() {
    this.isSurrenderModalOpen = false;
  }

  async confirmSurrender() {
    this.isSurrenderModalOpen = false;
    const state = this.battleService.currentState;
    // Setear LP a 0 y forzar derrota
    state.playerLp = 0;
    state.isGameOver = true;
    state.winner = 'player2';
    
    // Detener cualquier temporizador o turno activo de la IA
    this.aiService.stopListening();
    
    // Actualizar el estado visual
    this.battleService['battleState'].next({ ...state });
    this.cdr.detectChanges();

    // Guardar en el historial
    await this.saveMatchResult();
  }
}
