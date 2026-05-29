import { Component, OnInit, OnDestroy, ChangeDetectorRef, inject, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { BattleService } from '../../core/services/battle.service';
import { SupabaseService } from '../../core/services/supabase';
import { BattleState, BattleCard, TurnPhase } from '../../shared/models/battle.model';
import { PokemonCard } from '../../shared/components/pokemon-card/pokemon-card';
import { PokeapiService } from '../../core/services/pokeapi';
import { GameCard } from '../../shared/models/game-card.model';
import { PvpMatchService } from '../../core/services/pvp-match.service';
import { HistoryService } from '../../core/services/history.service';

@Component({
  selector: 'app-pvp-arena',
  standalone: true,
  imports: [CommonModule, PokemonCard, RouterLink],
  templateUrl: './pvp-arena.html',
  styleUrl: './pvp-arena.css'
})
export class PvpArena implements OnInit, OnDestroy {
  public battleService = inject(BattleService);
  private pokeapi    = inject(PokeapiService);
  private pvpMatch   = inject(PvpMatchService);
  private historyService = inject(HistoryService);
  private supabase   = inject(SupabaseService);
  private router     = inject(Router);
  private cdr        = inject(ChangeDetectorRef);
  private ngZone     = inject(NgZone);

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

  public activeFeedbacks: { id: number, text: string, color: string, targetPlayer: string, targetRow: string, targetIndex: number }[] = [];
  private feedbackIdCounter = 0;

  // ── Nombres de Jugadores y Modal ─────────────────────────────────────────────
  public playerName: string = 'Jugador';
  public rivalName: string = 'Rival';
  public isSurrenderModalOpen = false;

  // ── Estado de Revancha (Rematch) ──────────────────────────────────────────────
  public esperandoRevancha = false;
  public peticionRevanchaRecibida = false;
  public revanchaRechazadaMsg: string | null = null;

  // ── Getters ──────────────────────────────────────────────────────────────────

  get isAiTurn(): boolean {
    return false; // No hay IA en PvP
  }

  get isMyTurn(): boolean {
    return this.state?.currentTurn === 'player1' && !this.state?.isGameOver;
  }

  isHost(): boolean {
    return this.pvpMatch.isHost;
  }

  get isMainPhase(): boolean {
    return this.state?.turnPhase === 'MAIN_PHASE' && this.isMyTurn;
  }

  // ── Ciclo de vida ────────────────────────────────────────────────────────────

  async ngOnInit() {
    console.log('1. Entrando a Batalla...');
    this.loading = true;
    this.loadError = null;

    this.battleService.state$.subscribe(state => {
      this.state = state;
      this.cdr.detectChanges();

      if (this.state.isGameOver && !this.hasSavedResult) {
        this.saveMatchResult();
      }
    });

    if (this.pvpMatch.channel) {
      this.pvpMatch.channel.on('broadcast', { event: 'game_action' }, ({ payload }) => {
        this.handleRemoteAction(payload);
      });
    }

    this.pvpMatch.matchState$.subscribe(matchState => {
      if (matchState === 'DISCONNECTED' && !this.state?.isGameOver) {
        this.handleRemoteAction({ action: 'OPPONENT_SURRENDER', data: {} });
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
      if (!this.pvpMatch.currentRoomId) {
        this.router.navigate(['/pvp-lobby']);
        return;
      }

      console.log('2. Obteniendo sesión del jugador para nombres...');
      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (session) {
        this.playerName = session.user.user_metadata?.['username'] || session.user.email?.split('@')[0] || 'Jugador';
      }
      this.rivalName = this.pvpMatch.opponentUsername || 'Oponente';

      console.log('2.1. Obteniendo mazo del jugador...', { playerIds: this.pvpMatch.myDeckIds.length, enemyIds: this.pvpMatch.opponentDeckIds.length });
      const playerIds = this.pvpMatch.myDeckIds;
      const enemyIds = this.pvpMatch.opponentDeckIds;

      console.log('2. Obteniendo mazo del jugador...', { playerIds: playerIds.length, enemyIds: enemyIds.length });

      // GUARDIA: Verificación de arreglos
      if (!playerIds.length || !enemyIds.length) {
        throw new Error(`Faltan datos de los mazos para iniciar la batalla. Player: ${playerIds.length}, Enemy: ${enemyIds.length}`);
      }

      console.log('3. Resolviendo cartas desde PokeAPI...');
      // Sincronización Estricta de Promesas
      const [playerDeck, enemyDeck] = await Promise.all([
        Promise.all(playerIds.map((id: number) => this.pokeapi.getPokemonCard(id))),
        Promise.all(enemyIds.map((id: number) => this.pokeapi.getPokemonCard(id)))
      ]);

      console.log('4. Cartas resueltas correctamente.');
      // GUARDIA 2: Verificación de resultados hidratados
      if (!playerDeck || playerDeck.length === 0 || !enemyDeck || enemyDeck.length === 0) {
        throw new Error('Error crítico: Las cartas no pudieron resolverse desde la PokeAPI.');
      }

      // Snapshot profundo para evitar mutaciones durante la partida
      this.originalPlayerDeck = structuredClone(playerDeck);
      this.originalEnemyDeck = structuredClone(enemyDeck);

      if (this.pvpMatch.isHost) {
        console.log('5. Soy el Host. Barajando mazos y transmitiendo SYNC_DECKS...');
        const shuffledPlayer1 = this.battleService.shuffleDeck([...playerDeck]);
        const shuffledPlayer2 = this.battleService.shuffleDeck([...enemyDeck]);
        
        // El Host decide el primer turno antes de iniciar
        const hostGoesFirst = Math.random() < 0.5;
        
        setTimeout(() => {
          this.ngZone.run(() => {
            try {
              console.log('5.1. Host: Transmitiendo SYNC_DECKS...', { hostGoesFirst });
              this.broadcastAction('SYNC_DECKS', { 
                player1Deck: shuffledPlayer1, 
                player2Deck: shuffledPlayer2,
                hostGoesFirst: hostGoesFirst
              });
              
              console.log('5.2. Host: Ejecutando lógica local...');
              // 1. Iniciar el estado del tablero
              this.battleService.startGame(shuffledPlayer1, shuffledPlayer2, true);
              
              // 2. Robar cartas
              this.drawInitialHand(5);
              
              // 3. Apagar carga
              this.loading = false;
              this.loadError = null;
              
              // 4. Iniciar moneda local
              this.startCoinFlip(hostGoesFirst ? 'player' : 'ai');
              
              this.cdr.detectChanges();
            } catch (err) {
              console.error('Host: Fallo crítico al iniciar el juego local:', err);
              this.loadError = 'Error al iniciar la partida.';
              this.loading = false;
              this.cdr.detectChanges();
            }
          });
        }, 1500);

      } else {
        console.log('5. Soy el Guest. Esperando SYNC_DECKS del Host...');
        // Guest se queda esperando el broadcast SYNC_DECKS
        this.loading = true;
        this.loadError = 'Esperando al Host para iniciar la partida...';
      }

    } catch (e: any) {
      console.error('Error crítico durante la inicialización de la Arena:', e);
      this.loadError = 'Ocurrió un error inesperado. Intenta de nuevo.';
    } finally {
      if (this.pvpMatch.isHost || this.loadError === 'Ocurrió un error inesperado. Intenta de nuevo.') {
        // Host quita la carga al entrar a initGame
        // Guest NO quita la carga aquí, la quita cuando recibe SYNC_DECKS (en initGame)
        if (this.pvpMatch.isHost) {
          // El timeout de initGame lo manejará
        } else {
          this.loading = false;
        }
      }
      this.cdr.detectChanges();
      console.log('6. Setup bloque try finalizado.');
    }
  }

  private initGame(myDeck: GameCard[], enemyDeck: GameCard[], hostGoesFirst?: boolean) {
    this.battleService.startGame(myDeck, enemyDeck, true); // skipShuffle = true
    this.drawInitialHand(5);
    
    // 1. Apagamos el estado de carga
    this.loading = false;
    this.loadError = null;
    
    // 2. Disparar Sorteo Inicial
    if (this.pvpMatch.channel) {
      if (this.pvpMatch.isHost) {
        // Para el Host, si es true, él es el "player"
        this.startCoinFlip(hostGoesFirst ? 'player' : 'ai');
      } else {
        // Para el Guest, si el Host va primero (true), el Guest ve al host como 'ai' (player2)
        this.startCoinFlip(hostGoesFirst ? 'ai' : 'player');
      }
    } else {
      // Modo PvE Local
      this.startCoinFlip();
    }
    
    // 3. Forzamos el repintado
    this.cdr.detectChanges();
  }

  ngOnDestroy() {
    this.battleService.resetGame();
    this.pvpMatch.leaveRoom();
  }

  // ── Historial de Partidas ────────────────────────────────────────────────────
  private async saveMatchResult() {
    this.hasSavedResult = true;
    try {
      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session) return;
      
      const resultado = this.state.winner === 'player1' ? 'Victoria' : 'Derrota';
      const tipoPartida = 'PvP'; 
      const oponenteName = this.pvpMatch.opponentUsername || 'Oponente PvP';

      await this.historyService.guardarResultadoPartida({
        partida_id: this.pvpMatch.currentRoomId || crypto.randomUUID(),
        user_id: session.user.id,
        tipo_partida: tipoPartida,
        oponente: oponenteName,
        resultado: resultado,
        cartas_utilizadas: this.originalPlayerDeck,
        cartas_oponente: this.originalEnemyDeck
      });
    } catch (e) {
      console.error('Error procesando el guardado de la partida:', e);
    }
  }

  // ── Sincronización PvP ───────────────────────────────────────────────────────

  broadcastAction(action: string, payload: any = {}) {
    if (!this.pvpMatch.channel) return;
    this.pvpMatch.channel.send({
      type: 'broadcast',
      event: 'game_action',
      payload: { action, data: payload }
    });
  }

  handleRemoteAction(payload: any) {
    // Si recibimos una acción remota, significa que el rival la ejecutó en su turno.
    // O si es una acción que ignora turnos (como rendición).
    const { action, data } = payload;
    console.log('Remote action received:', action, data);

    switch (action) {
      case 'SYNC_DECKS':
        if (!this.pvpMatch.isHost) {
          this.ngZone.run(() => {
            try {
              console.log('Guest: Recibidos mazos barajados del host.', data);
              
              // 1. Iniciar tablero con mazos invertidos
              this.battleService.startGame(data.player2Deck, data.player1Deck, true);
              
              // 2. Robar 5 cartas iniciales
              console.log('Guest: Repartiendo cartas...');
              this.drawInitialHand(5);
              
              // 3. Apagar pantalla de carga
              console.log('Guest: Apagando estado de carga...');
              this.loading = false;
              this.loadError = null;
              
              // 4. Forzar turno e iniciar animación
              const startsFirst = data.hostGoesFirst ? 'ai' : 'player';
              console.log('Guest: Iniciando animación de moneda. Resultado forzado:', startsFirst);
              this.startCoinFlip(startsFirst);
              
              this.cdr.detectChanges();
            } catch (err) {
              console.error('Guest: Fallo crítico procesando SYNC_DECKS:', err);
              this.loadError = 'Error sincronizando la partida con el Host.';
              this.loading = false;
              this.cdr.detectChanges();
            }
          });
        }
        break;
      case 'NEXT_PHASE':
        this.battleService.nextPhase();
        this.cdr.detectChanges();
        break;
      case 'DRAW_CARD':
        const enemyDeck = this.state.player2.deck;
        if (enemyDeck.length > 0) {
          const [drawn] = enemyDeck.splice(0, 1);
          this.state.player2.hand.push(drawn);
          this.battleService.updateDeck('player2', enemyDeck);
          this.cdr.detectChanges();
        }
        break;
      case 'SUMMON_CARD':
        this.battleService.placeCardOnBoard('player2', data.row, data.index, data.card, data.position);
        if (this.state.player2.hand.length > 0) this.state.player2.hand.pop();
        this.cdr.detectChanges();
        break;
      case 'SET_TRAP':
        this.battleService.placeCardOnBoard('player2', data.row as 'vanguard' | 'rearguard', data.index, data.card, 'defensa');
        const bCard = this.state.player2[data.row as 'vanguard' | 'rearguard'][data.index];
        if (bCard) bCard.bocaAbajo = true;
        if (this.state.player2.hand.length > 0) this.state.player2.hand.pop();
        this.cdr.detectChanges();
        break;
      case 'HEAL_CARD':
        const hc = this.state.player2[data.row as 'vanguard' | 'rearguard'][data.index];
        if (hc) {
          hc.currentHp = Math.min((hc.currentHp ?? 0) + 400, hc.hp);
        }
        if (this.state.player2.hand.length > 0) this.state.player2.hand.pop();
        this.cdr.detectChanges();
        break;
      case 'BUFF_CARD':
        const bc = this.state.player2[data.row as 'vanguard' | 'rearguard'][data.index];
        if (bc) { bc.attack += 300; bc.temporaryAttackBuff += 300; }
        if (this.state.player2.hand.length > 0) this.state.player2.hand.pop();
        this.cdr.detectChanges();
        break;
      case 'RETURN_ENEMY_CARD':
        const myCard = this.state.player1[data.row as 'vanguard' | 'rearguard'][data.index];
        if (myCard) {
          const originalCard: GameCard = { ...myCard } as any;
          this.state.player1[data.row as 'vanguard' | 'rearguard'][data.index] = null;
          this.playerHand.push(originalCard);
        }
        if (this.state.player2.hand.length > 0) this.state.player2.hand.pop();
        this.cdr.detectChanges();
        break;
      case 'CHANGE_POSITION':
        this.battleService.changeBattlePosition('player2', data.row, data.index, data.position);
        this.cdr.detectChanges();
        break;
      case 'MOVE_ROW':
        const movedCard = this.state.player2.rearguard[data.sourceIndex];
        if (movedCard) {
          this.state.player2.vanguard[data.targetIndex] = movedCard;
          this.state.player2.rearguard[data.sourceIndex] = null;
          movedCard.hasChangedPosition = true;
          this.battleService['battleState'].next({ ...this.state });
        }
        this.cdr.detectChanges();
        break;
      case 'ATTACK':
        if (data.type === 'direct') {
          this.battleService.executeAttack(data.attackerIndex, 'direct', 'player2');
        } else {
          this.battleService.executeAttack(data.attackerIndex, data.targetIndex, 'player2');
        }
        this.cdr.detectChanges();
        break;
      case 'USE_MAGIC':
        this.activatedMagicMessage = `¡El Rival activó una carta de Ayuda!`;
        if (this.state.player2.hand.length > 0) this.state.player2.hand.pop();
        setTimeout(() => { this.activatedMagicMessage = null; this.cdr.detectChanges(); }, 2000);
        this.cdr.detectChanges();
        break;
      case 'REMATCH_REQUEST':
        this.ngZone.run(() => {
          this.peticionRevanchaRecibida = true;
          this.cdr.detectChanges();
        });
        break;
      case 'REMATCH_ACCEPTED':
        this.ngZone.run(() => {
          this.resetMatch();
        });
        break;
      case 'REMATCH_DECLINED':
        this.ngZone.run(() => {
          this.esperandoRevancha = false;
          this.revanchaRechazadaMsg = 'El rival ha rechazado la revancha.';
          this.cdr.detectChanges();
          
          setTimeout(() => {
            this.handleRegresarMenu();
          }, 3000);
        });
        break;
      case 'OPPONENT_SURRENDER':
        this.state.isGameOver = true;
        this.state.winner = 'player1';
        this.activatedMagicMessage = '¡El oponente se ha desconectado o rendido!';
        this.cdr.detectChanges();
        if (!this.hasSavedResult) {
          this.saveMatchResult();
        }
        break;
    }
  }

  // ── Sorteo de turno ──────────────────────────────────────────────────────────

  startCoinFlip(precomputedResult?: 'player' | 'ai') {
    this.showCoinFlip = true;
    this.coinFlipping = true;
    this.coinResult = null;
    this.cdr.detectChanges();

    // Bloquear ambos hasta que se decida
    const state = this.battleService.currentState;
    state.currentTurn = 'player2'; 
    this.battleService['battleState'].next({ ...state });

    // Animación de moneda (2.5 segundos)
    setTimeout(() => {
      let playerGoesFirst = Math.random() < 0.5;
      
      // Si estamos en PvP, usamos el resultado precomputado del Host
      if (precomputedResult) {
        playerGoesFirst = precomputedResult === 'player';
      }
      
      this.coinResult = playerGoesFirst ? 'player' : 'ai';
      this.coinResultText = playerGoesFirst ? '¡TÚ EMPIEZAS!' : 'RIVAL EMPIEZA';
      this.coinFlipping = false;
      this.cdr.detectChanges();

      // Cerrar modal 2 segundos después de mostrar el resultado
      setTimeout(() => {
        this.showCoinFlip = false;
        
        // Seteamos el turno correcto
        this.battleService.setFirstTurn(playerGoesFirst ? 'player1' : 'player2');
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
    if (!this.isMyTurn) return;
    const state = this.battleService.currentState;
    const deck = state.player1.deck;
    if (deck.length === 0) return;
    const [drawn] = deck.splice(0, 1);
    this.playerHand = [...this.playerHand, drawn];
    this.battleService.updateDeck('player1', deck);
    this.cdr.detectChanges();
    this.broadcastAction('DRAW_CARD');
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
    
    this.broadcastAction('USE_MAGIC', { cardId: card.id });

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
        this.broadcastAction('SET_TRAP', { row, index: slotIndex, card });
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
      this.broadcastAction('SUMMON_CARD', { row, index, card, position });
    }, 400);
  }

  handleVolverAJugar() {
    this.esperandoRevancha = true;
    this.broadcastAction('REMATCH_REQUEST');
  }

  aceptarRevancha() {
    this.peticionRevanchaRecibida = false;
    this.broadcastAction('REMATCH_ACCEPTED');
    this.resetMatch();
  }

  rechazarRevancha() {
    this.peticionRevanchaRecibida = false;
    this.broadcastAction('REMATCH_DECLINED');
    this.handleRegresarMenu();
  }

  resetMatch() {
    // 1. Limpiar estado de UI y modal
    this.state.isGameOver = false; 
    this.esperandoRevancha = false;
    this.peticionRevanchaRecibida = false;
    this.revanchaRechazadaMsg = null;
    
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

    // 2. Si es Host, generamos nuevos mazos y transmitimos SYNC_DECKS
    // Si es Guest, simplemente mostramos loading y esperamos SYNC_DECKS
    if (this.pvpMatch.isHost) {
      this.loading = true;
      const shuffledPlayer1 = this.battleService.shuffleDeck([...this.originalPlayerDeck]);
      const shuffledPlayer2 = this.battleService.shuffleDeck([...this.originalEnemyDeck]);
      const hostGoesFirst = Math.random() < 0.5;
      
      setTimeout(() => {
        this.broadcastAction('SYNC_DECKS', { 
          player1Deck: shuffledPlayer1, 
          player2Deck: shuffledPlayer2,
          hostGoesFirst: hostGoesFirst
        });
        
        this.battleService.startGame(shuffledPlayer1, shuffledPlayer2, true);
        this.drawInitialHand(5);
        this.loading = false;
        this.startCoinFlip(hostGoesFirst ? 'player' : 'ai');
        this.cdr.detectChanges();
      }, 1000);
    } else {
      this.loading = true;
      this.loadError = 'Preparando la revancha...';
    }
    this.cdr.detectChanges();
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
    this.broadcastAction('NEXT_PHASE');
  }

  handleRegresarMenu() {
    this.router.navigate(['/home']);
  }

  // ── Acciones sobre cartas en el tablero ──────────────────────────────────────

  onCardClick(row: 'vanguard' | 'rearguard', index: number, card: BattleCard | null) {
    if (!this.isMyTurn) return;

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
        // Curar exactamente 400 HP respetando el máximo original
        card.currentHp = Math.min((card.currentHp ?? 0) + 400, card.hp); 
        
        // Destrabar la UI (limpia pendingHealSelection y oculta la selección)
        this.finishInteractiveMagic();
        
        // Emitir Evento a Supabase para el rival
        this.broadcastAction('HEAL_CARD', { row, index });
        this.cdr.detectChanges();
      }
      return;
    }

    if (this.pendingBuffSelection) {
      // Aplicar Ataque X
      card.attack += 300;
      card.temporaryAttackBuff += 300;
      this.finishInteractiveMagic();
      this.broadcastAction('BUFF_CARD', { row, index });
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
    this.broadcastAction('CHANGE_POSITION', { row, index, position: newPosition });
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
    this.broadcastAction('MOVE_ROW', { sourceIndex, targetIndex });
  }

  // ── Combate ──────────────────────────────────────────────────────────────────

  selectAttacker(index: number, card: BattleCard | null) {
    if (!this.isMyTurn) return;
    if (this.state.turnPhase !== 'BATTLE_PHASE') return;
    if (!card || !card.isAlive) return;
    
    // Bloqueos de ataque
    if (card.hasAttacked) return;
    if (card.battlePosition === 'defensa') return;

    this.selectedHandIndex = null; // Cancelar selección de mano
    this.selectedAttackerIndex = this.selectedAttackerIndex === index ? null : index;
  }

  selectDefender(index: number, card: BattleCard | null, row: 'vanguard' | 'rearguard' = 'vanguard') {
    if (!this.isMyTurn) return;
    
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
      this.broadcastAction('RETURN_ENEMY_CARD', { row, index });
      return;
    }

    if (this.state.turnPhase !== 'BATTLE_PHASE') return;
    if (this.selectedAttackerIndex === null) return;
    if (!card || !card.isAlive) return;

    this.battleService.executeAttack(this.selectedAttackerIndex, index);
    this.broadcastAction('ATTACK', { attackerIndex: this.selectedAttackerIndex, targetIndex: index, type: 'monster' });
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
    if (!this.isMyTurn) return;
    if (this.state.turnPhase !== 'BATTLE_PHASE') return;
    if (this.selectedAttackerIndex === null) return;
    if (this.hasEnemyDefenders()) return; // Solo si no hay bloqueadores
    
    const attacker = this.state.player1.vanguard[this.selectedAttackerIndex!];
    if (!attacker || attacker.hasAttacked || attacker.battlePosition === 'defensa') return;

    this.battleService.executeAttack(this.selectedAttackerIndex!, 'direct', 'player1');
    this.broadcastAction('ATTACK', { attackerIndex: this.selectedAttackerIndex, targetIndex: 'direct', type: 'direct' });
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
    if (card && card.tipoCarta === 'trampa' && row === 'vanguard') return true;
    return false;
  }

  /** ¿El slot vacío es un objetivo válido para invocar? */
  isValidSummonTarget(row: 'vanguard' | 'rearguard', index: number): boolean {
    if (this.selectedHandIndex === null) return false;
    if (this.pendingBuffSelection || this.pendingEnemyReturnSelection || this.pendingHealSelection) return false;
    if (!this.isMainPhase) return false;
    const card = this.playerHand[this.selectedHandIndex];
    if (!card) return false;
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

  // ── Rendición PvP ────────────────────────────────────────────────────────────────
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
    state.winner = 'player2'; // Gana el rival
    
    // Emitir el evento de rendición al oponente
    this.broadcastAction('OPPONENT_SURRENDER', {});
    
    // Actualizar el estado visual local
    this.battleService['battleState'].next({ ...state });
    this.cdr.detectChanges();

    // Guardar en el historial
    await this.saveMatchResult();
  }
}
