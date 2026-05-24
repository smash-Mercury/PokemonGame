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
    isGameOver: false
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
      vanguard: [null, null, null],
      rearguard: [null, null, null],
      graveyard: []
    };
  }

  public startGame(playerDeck: GameCard[], enemyDeck: GameCard[]) {
    const state = { ...this.initialState };
    
    // Configurar jugador 1
    state.player1.deck = [...playerDeck];
    this.drawInitialCards(state.player1);

    // Configurar jugador 2
    state.player2.deck = [...enemyDeck];
    this.drawInitialCards(state.player2);

    state.turnPhase = 'DRAW_PHASE';
    this.battleState.next(state);
    
    // Auto-transición a Main Phase inicial
    setTimeout(() => this.nextPhase(), 1000);
  }

  private drawInitialCards(player: PlayerState) {
    // Para simplificar: Toma las 3 primeras cartas del mazo y las pone en vanguardia
    for (let i = 0; i < 3; i++) {
      if (player.deck.length > 0) {
        const card = player.deck.shift()!;
        player.vanguard[i] = this.toBattleCard(card);
      }
    }
  }

  private toBattleCard(card: GameCard): BattleCard {
    return {
      ...card,
      currentHp: card.hp,
      isAlive: true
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
    defenderIndex: number,
    attackingPlayer?: 'player1' | 'player2'
  ) {
    const state = this.battleState.value;
    if (state.turnPhase !== 'BATTLE_PHASE') return;

    const activePlayer = attackingPlayer ?? state.currentTurn;
    const defenderPlayer = activePlayer === 'player1' ? 'player2' : 'player1';

    const attacker = state[activePlayer].vanguard[attackerIndex];
    const defender = state[defenderPlayer].vanguard[defenderIndex];

    if (!attacker || !defender) return;

    // Calcular Daño con tabla de efectividad
    const multiplier = this.getDamageMultiplier(
      attacker.types?.[0] ?? 'normal',
      defender.types?.[0] ?? 'normal'
    );
    const damage = Math.max(1, Math.floor(attacker.attack * multiplier));

    defender.currentHp = Math.max(0, defender.currentHp - damage);

    if (defender.currentHp === 0) {
      defender.isAlive = false;
      state[defenderPlayer].vanguard[defenderIndex] = null;
      state[defenderPlayer].graveyard.push(defender);
    }

    this.checkWinCondition(state);
    this.battleState.next({ ...state });
  }

  /** Mueve cartas de la Retaguardia hacia huecos en la Vanguardia (usado por la IA) */
  public fillVanguardFromRearguard(player: 'player1' | 'player2') {
    const state = this.battleState.value;
    const p = state[player];
    let changed = false;

    for (let vi = 0; vi < p.vanguard.length; vi++) {
      if (p.vanguard[vi] !== null) continue;
      // Buscar la primera carta disponible en Retaguardia
      const riIdx = p.rearguard.findIndex(c => c !== null);
      if (riIdx === -1) break;
      p.vanguard[vi] = p.rearguard[riIdx];
      p.rearguard[riIdx] = null;
      changed = true;
    }

    if (changed) this.battleState.next({ ...state });
  }

  private getDamageMultiplier(atkType: string, defType: string): number {
    const chart = this.typeChart[atkType.toLowerCase()];
    if (chart && chart[defType.toLowerCase()] !== undefined) {
      return chart[defType.toLowerCase()];
    }
    return 1; // Daño normal por defecto
  }

  private checkWinCondition(state: BattleState) {
    const p1Dead = state.player1.vanguard.every(c => c === null) && state.player1.rearguard.every(c => c === null) && state.player1.deck.length === 0 && state.player1.hand.length === 0;
    const p2Dead = state.player2.vanguard.every(c => c === null) && state.player2.rearguard.every(c => c === null) && state.player2.deck.length === 0 && state.player2.hand.length === 0;

    if (p1Dead) {
      state.isGameOver = true;
      state.winner = 'player2';
    } else if (p2Dead) {
      state.isGameOver = true;
      state.winner = 'player1';
    }
  }
}
