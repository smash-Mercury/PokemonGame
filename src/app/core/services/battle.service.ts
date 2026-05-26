import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { GameCard } from '../../shared/models/game-card.model';
import { BattleState, BattleCard, PlayerState, TurnPhase } from '../../shared/models/battle.model';

@Injectable({
  providedIn: 'root'
})
export class BattleService {
  private initialState: BattleState = {
    player1: this.createEmptyPlayer('p1', 'Jugador Local'),
    player2: this.createEmptyPlayer('p2', 'Dummy Rival'),
    currentTurn: 'player1',
    turnPhase: 'DRAW_PHASE',
    turnNumber: 1,
    isGameOver: false,
    playerLp: 4000,
    rivalLp: 4000
  };

  private battleState = new BehaviorSubject<BattleState>(this.initialState);
  public state$: Observable<BattleState> = this.battleState.asObservable();

  /** Acceso sincrónico al estado actual (para la IA) */
  get currentState(): BattleState {
    return this.battleState.value;
  }

  // Matriz simplificada de efectividad (Atacante -> Defensor)
  // 1 = Normal, 2 = Súper Efectivo, 0.5 = Poco Efectivo
  private typeChart: Record<string, Record<string, number>> = {
    'water': { 'fire': 2, 'grass': 0.5, 'water': 0.5, 'electric': 1 },
    'fire': { 'grass': 2, 'water': 0.5, 'fire': 0.5, 'electric': 1 },
    'grass': { 'water': 2, 'fire': 0.5, 'grass': 0.5, 'electric': 1 },
    'electric': { 'water': 2, 'grass': 0.5, 'electric': 0.5, 'fire': 1 },
    'normal': { 'ghost': 0, 'rock': 0.5, 'steel': 0.5 }
  };

  constructor() {}

  private createEmptyPlayer(id: string, name: string): PlayerState {
    return {
      playerId: id,
      playerName: name,
      deck: [],
      hand: [],
      vanguard: [null, null, null, null],
      rearguard: [null, null, null, null],
      graveyard: []
    };
  }

  public startGame(playerDeck: GameCard[], enemyDeck: GameCard[]) {
    // Clonar el estado inicial limpio (vanguardia y retaguardia vacías)
    const p1 = this.createEmptyPlayer('p1', 'Jugador Local');
    const p2 = this.createEmptyPlayer('p2', 'Dummy Rival');

    // Jugador 1: mazo completo, tablero vacío (el jugador invoca manualmente)
    p1.deck = [...playerDeck];

    // Jugador 2 (IA): roba 5 cartas a mano, tablero vacío al inicio
    p2.deck = [...enemyDeck];
    this.drawAiInitialHand(p2);

    const state: BattleState = {
      player1: p1,
      player2: p2,
      currentTurn: 'player1',
      turnPhase: 'MAIN_PHASE',
      turnNumber: 1,
      isGameOver: false,
      playerLp: 4000,
      rivalLp: 4000
    };

    this.battleState.next(state);
  }

  /** La IA roba 5 cartas a su mano interna. Tablero vacío al inicio. */
  private drawAiInitialHand(player: PlayerState) {
    for (let i = 0; i < 5 && player.deck.length > 0; i++) {
      player.hand.push(player.deck.shift()!);
    }
    // Resultado: mano.length = 5, deck.length = 10, tablero vacío
  }

  private toBattleCard(card: GameCard, position: 'ataque' | 'defensa' = 'ataque'): BattleCard {
    return {
      ...card,
      currentHp: card.hp,
      isAlive: true,
      battlePosition: position,
      hasAttacked: false,
      turnSummoned: this.battleState.value.turnNumber,
      hasChangedPosition: false
    };
  }

  public nextPhase() {
    const state = this.battleState.value;
    if (state.isGameOver) return;

    const phases: TurnPhase[] = ['DRAW_PHASE', 'MAIN_PHASE', 'BATTLE_PHASE', 'END_PHASE'];
    const currentIndex = phases.indexOf(state.turnPhase);

    if (currentIndex === phases.length - 1) {
      // Cambio de Turno
      state.currentTurn = state.currentTurn === 'player1' ? 'player2' : 'player1';
      state.turnPhase = 'DRAW_PHASE';
      if (state.currentTurn === 'player1') state.turnNumber++;
      
      // Resetear estados por turno para el jugador activo
      const activeP = state[state.currentTurn];
      const resetCards = (row: (BattleCard | null)[]) => {
        row.forEach(c => {
          if (c) {
            c.hasAttacked = false;
            c.hasChangedPosition = false;
          }
        });
      };
      resetCards(activeP.vanguard);
      resetCards(activeP.rearguard);

      // Auto robo
      this.handleDrawPhase(state);
    } else {
      state.turnPhase = phases[currentIndex + 1];
    }

    this.battleState.next({ ...state });
  }

  private handleDrawPhase(state: BattleState) {
    const activePlayer = state.currentTurn === 'player1' ? state.player1 : state.player2;
    if (activePlayer.deck.length > 0) {
      activePlayer.hand.push(activePlayer.deck.shift()!);
    }
    // Si no hay cartas para robar y la vanguardia está vacía, pierde.
  }

  public executeAttack(
    attackerIndex: number,
    defenderIndex: number | 'direct',
    attackingPlayer?: 'player1' | 'player2'
  ) {
    const state = this.battleState.value;
    if (state.turnPhase !== 'BATTLE_PHASE') return;

    const activePlayer = attackingPlayer ?? state.currentTurn;
    const defenderPlayer = activePlayer === 'player1' ? 'player2' : 'player1';

    const attacker = state[activePlayer].vanguard[attackerIndex];
    if (!attacker || !attacker.isAlive || attacker.hasAttacked || attacker.battlePosition === 'defensa') return;

    // Registrar el ataque
    attacker.hasAttacked = true;

    const multiplierBase = 1; // sin type advantage en ataque directo

    if (defenderIndex === 'direct') {
      // Ataque directo a los LP cuando no hay bloqueadores
      const directDamage = Math.max(1, attacker.attack);
      if (defenderPlayer === 'player2') {
        state.rivalLp = Math.max(0, state.rivalLp - directDamage);
      } else {
        state.playerLp = Math.max(0, state.playerLp - directDamage);
      }
      this.checkWinCondition(state);
      this.battleState.next({ ...state });
      return;
    }

    const defender = state[defenderPlayer].vanguard[defenderIndex as number];
    if (!defender || !defender.isAlive) return;

    // Calcular Daño con tabla de efectividad
    const multiplier = this.getDamageMultiplier(
      attacker.types?.[0] ?? 'normal',
      defender.types?.[0] ?? 'normal'
    );
    const finalAtk = Math.max(1, Math.floor(attacker.attack * multiplier));

    if (defender.battlePosition === 'defensa') {
      const finalDef = Math.floor(defender.defense * multiplier);
      if (finalAtk > finalDef) {
        // Daño Perforante
        defender.isAlive = false;
        state[defenderPlayer].vanguard[defenderIndex as number] = null;
        state[defenderPlayer].graveyard.push(defender);
        const overflowDamage = finalAtk - finalDef;
        if (defenderPlayer === 'player2') {
          state.rivalLp = Math.max(0, state.rivalLp - overflowDamage);
        } else {
          state.playerLp = Math.max(0, state.playerLp - overflowDamage);
        }
      } else {
        // ATK <= DEF: No pasa nada, 0 daño
      }
    } else {
      // Posición de Ataque (comportamiento por defecto)
      defender.currentHp = Math.max(0, defender.currentHp - finalAtk);
      if (defender.currentHp === 0) {
        defender.isAlive = false;
        state[defenderPlayer].vanguard[defenderIndex as number] = null;
        state[defenderPlayer].graveyard.push(defender);
        // Exceso de daño a LP si se desea (según regla original, el ataque sobrante a HP se aplica a LP)
        const overflow = finalAtk - defender.hp; // asumimos hp base
        if (overflow > 0) {
           if (defenderPlayer === 'player2') state.rivalLp = Math.max(0, state.rivalLp - overflow);
           else state.playerLp = Math.max(0, state.playerLp - overflow);
        }
      }
    }

    this.checkWinCondition(state);
    this.battleState.next({ ...state });
  }

  /** Mueve cartas de la Retaguardia hacia huecos en la Vanguardia (fallback) */
  public fillVanguardFromRearguard(player: 'player1' | 'player2') {
    const state = this.battleState.value;
    const p = state[player];
    let changed = false;

    for (let vi = 0; vi < p.vanguard.length; vi++) {
      if (p.vanguard[vi] !== null) continue;
      const riIdx = p.rearguard.findIndex(c => c !== null);
      if (riIdx === -1) break;
      p.vanguard[vi] = p.rearguard[riIdx];
      p.rearguard[riIdx] = null;
      changed = true;
    }

    if (changed) this.battleState.next({ ...state });
  }

  /** Invoca cartas de la mano al tablero (vanguardia primero, luego retaguardia) */
  public placeHandCardsOnBoard(player: 'player1' | 'player2') {
    const state = this.battleState.value;
    const p = state[player];

    const fillRow = (row: (BattleCard | null)[]) => {
      for (let i = 0; i < row.length && p.hand.length > 0; i++) {
        if (row[i] !== null) continue;
        const card = p.hand.shift()!;
        row[i] = this.toBattleCard(card);
      }
    };

    fillRow(p.vanguard);
    fillRow(p.rearguard);

    this.battleState.next({ ...state });
  }

  private getDamageMultiplier(atkType: string, defType: string): number {
    const chart = this.typeChart[atkType.toLowerCase()];
    if (chart && chart[defType.toLowerCase()] !== undefined) {
      return chart[defType.toLowerCase()];
    }
    return 1; // Daño normal por defecto
  }

  private checkWinCondition(state: BattleState) {
    // Victoria por LP a 0
    if (state.rivalLp <= 0) {
      state.isGameOver = true;
      state.winner = 'player1';
      return;
    }
    if (state.playerLp <= 0) {
      state.isGameOver = true;
      state.winner = 'player2';
      return;
    }
    // Victoria por agotar el mazo y el tablero (condición original de respaldo)
    const p1Dead = state.player1.vanguard.every(c => c === null)
      && state.player1.rearguard.every(c => c === null)
      && state.player1.deck.length === 0
      && state.player1.hand.length === 0;
    const p2Dead = state.player2.vanguard.every(c => c === null)
      && state.player2.rearguard.every(c => c === null)
      && state.player2.deck.length === 0
      && state.player2.hand.length === 0;

    if (p1Dead) { state.isGameOver = true; state.winner = 'player2'; }
    else if (p2Dead) { state.isGameOver = true; state.winner = 'player1'; }
  }

  /** Fuerza el primer turno (usado tras el sorteo de moneda) */
  public setFirstTurn(player: 'player1' | 'player2') {
    const state = this.battleState.value;
    state.currentTurn = player;
    this.battleState.next({ ...state });
  }

  /** Actualiza el mazo de un jugador (después de robar cartas a la mano) */
  public updateDeck(player: 'player1' | 'player2', deck: GameCard[]) {
    const state = this.battleState.value;
    state[player].deck = [...deck];
    this.battleState.next({ ...state });
  }

  /** Coloca una carta en el tablero desde fuera del servicio (invocación desde la mano) */
  public placeCardOnBoard(
    player: 'player1' | 'player2',
    row: 'vanguard' | 'rearguard',
    slotIndex: number,
    card: GameCard,
    position: 'ataque' | 'defensa' = 'ataque'
  ) {
    const state = this.battleState.value;
    if (state[player][row][slotIndex] !== null) return;
    const battleCard = this.toBattleCard(card, position);
    state[player][row][slotIndex] = battleCard;
    this.battleState.next({ ...state });
  }

  /** Cambiar posición de batalla (solo Main Phase, 1 vez por turno, no en turno de invocación) */
  public changeBattlePosition(player: 'player1' | 'player2', row: 'vanguard' | 'rearguard', slotIndex: number, newPosition: 'ataque' | 'defensa') {
    const state = this.battleState.value;
    if (state.turnPhase !== 'MAIN_PHASE') return;
    if (state.currentTurn !== player) return;

    const card = state[player][row][slotIndex];
    if (!card) return;
    
    // Validar reglas
    if (card.turnSummoned === state.turnNumber) return;
    if (card.hasChangedPosition) return;
    if (card.battlePosition === newPosition) return;

    card.battlePosition = newPosition;
    card.hasChangedPosition = true;
    
    this.battleState.next({ ...state });
  }
}

