import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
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

  public damageFeedback$ = new Subject<{targetPlayer: string, targetRow: string, targetIndex: number, multiplier: number, attackType: string}>();

  // Matriz completa de efectividad (Atacante -> Defensor)
  // 1 = Normal, 2 = Súper Efectivo, 0.5 = Poco Efectivo, 0 = Inmune
  private typeChart: Record<string, Record<string, number>> = {
    'normal': { 'rock': 0.5, 'ghost': 0, 'steel': 0.5 },
    'fire': { 'fire': 0.5, 'water': 0.5, 'grass': 2, 'ice': 2, 'bug': 2, 'rock': 0.5, 'dragon': 0.5, 'steel': 2 },
    'water': { 'fire': 2, 'water': 0.5, 'grass': 0.5, 'ground': 2, 'rock': 2, 'dragon': 0.5 },
    'electric': { 'water': 2, 'electric': 0.5, 'grass': 0.5, 'ground': 0, 'flying': 2, 'dragon': 0.5 },
    'grass': { 'fire': 0.5, 'water': 2, 'grass': 0.5, 'poison': 0.5, 'ground': 2, 'flying': 0.5, 'bug': 0.5, 'rock': 2, 'dragon': 0.5, 'steel': 0.5 },
    'ice': { 'fire': 0.5, 'water': 0.5, 'grass': 2, 'ice': 0.5, 'ground': 2, 'flying': 2, 'dragon': 2, 'steel': 0.5 },
    'fighting': { 'normal': 2, 'ice': 2, 'poison': 0.5, 'flying': 0.5, 'psychic': 0.5, 'bug': 0.5, 'rock': 2, 'ghost': 0, 'dark': 2, 'steel': 2, 'fairy': 0.5 },
    'poison': { 'grass': 2, 'poison': 0.5, 'ground': 0.5, 'rock': 0.5, 'ghost': 0.5, 'steel': 0, 'fairy': 2 },
    'ground': { 'fire': 2, 'electric': 2, 'grass': 0.5, 'poison': 2, 'flying': 0, 'bug': 0.5, 'rock': 2, 'steel': 2 },
    'flying': { 'electric': 0.5, 'grass': 2, 'fighting': 2, 'bug': 2, 'rock': 0.5, 'steel': 0.5 },
    'psychic': { 'fighting': 2, 'poison': 2, 'psychic': 0.5, 'dark': 0, 'steel': 0.5 },
    'bug': { 'fire': 0.5, 'grass': 2, 'fighting': 0.5, 'poison': 0.5, 'flying': 0.5, 'psychic': 2, 'ghost': 0.5, 'dark': 2, 'steel': 0.5, 'fairy': 0.5 },
    'rock': { 'fire': 2, 'ice': 2, 'fighting': 0.5, 'ground': 0.5, 'flying': 2, 'bug': 2, 'steel': 0.5 },
    'ghost': { 'normal': 0, 'psychic': 2, 'dark': 0.5, 'ghost': 2 },
    'dragon': { 'dragon': 2, 'steel': 0.5, 'fairy': 0 },
    'dark': { 'fighting': 0.5, 'psychic': 2, 'ghost': 2, 'dark': 0.5, 'fairy': 0.5 },
    'steel': { 'fire': 0.5, 'water': 0.5, 'electric': 0.5, 'ice': 2, 'rock': 2, 'steel': 0.5, 'fairy': 2 },
    'fairy': { 'fire': 0.5, 'fighting': 2, 'poison': 0.5, 'dragon': 2, 'dark': 2, 'steel': 0.5 }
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

  public resetGame() {
    // Clonar un estado limpio basado en initialState
    const cleanState = {
      ...this.initialState,
      player1: this.createEmptyPlayer('p1', 'Jugador Local'),
      player2: this.createEmptyPlayer('p2', 'Dummy Rival')
    };
    this.battleState.next(cleanState);
  }

  public startGame(playerDeck: GameCard[], enemyDeck: GameCard[]) {
    // Clonar el estado inicial limpio (vanguardia y retaguardia vacías)
    const p1 = this.createEmptyPlayer('p1', 'Jugador Local');
    const p2 = this.createEmptyPlayer('p2', 'Dummy Rival');

    // Jugador 1: mazo completo barajado, tablero vacío (el jugador invoca manualmente)
    p1.deck = this.shuffleDeck([...playerDeck]);

    // Jugador 2 (IA): mazo barajado, roba 5 cartas a mano, tablero vacío al inicio
    p2.deck = this.shuffleDeck([...enemyDeck]);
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
  }

  /** Algoritmo de mezcla de Fisher-Yates */
  private shuffleDeck(deck: GameCard[]): GameCard[] {
    const shuffled = [...deck];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }

  private toBattleCard(card: GameCard, position: 'ataque' | 'defensa' = 'ataque'): BattleCard {
    return {
      ...card,
      currentHp: card.hp,
      isAlive: true,
      battlePosition: position,
      hasAttacked: false,
      turnSummoned: this.battleState.value.turnNumber,
      hasChangedPosition: false,
      baseAttack: card.attack || 0,
      temporaryAttackBuff: 0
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
            // Reset de buffs temporales (su ataque vuelve al base)
            c.attack = c.baseAttack;
            c.temporaryAttackBuff = 0;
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

  // ── GESTOR DE TRAMPAS ────────────────────────────────────────────────────────
  /** Evalúa si hay trampas que cumplan la condición y las activa. Retorna true si el evento debe interrumpirse. */
  private checkTraps(player: 'player1' | 'player2', triggerEvent: string, payload: any): boolean {
    const state = this.battleState.value;
    const rearguard = state[player].rearguard;
    let interrupted = false;

    for (let i = 0; i < rearguard.length; i++) {
      const card = rearguard[i];
      if (!card || card.tipoCarta !== 'trampa' || !card.bocaAbajo) continue;

      if (triggerEvent === 'on_attack_declared' && card.efectoId === 'paralizador') {
        const { attacker } = payload;
        console.log('¡Trampa Activada! Paralizador: Interrumpe el ataque.');
        attacker.hasAttacked = true; // Pierde el ataque
        interrupted = true;
        this.consumeTrap(player, i, card, state);
        break; // Solo activa una trampa del mismo tipo
      }

      if (triggerEvent === 'before_damage_taken' && card.efectoId === 'manto_espejo') {
        const { damage } = payload;
        console.log(`¡Trampa Activada! Manto Espejo: Refleja ${damage} de daño al rival.`);
        // Reflejar el daño al rival en lugar del jugador actual
        const rival = player === 'player1' ? 'player2' : 'player1';
        if (rival === 'player2') state.rivalLp = Math.max(0, state.rivalLp - damage);
        else state.playerLp = Math.max(0, state.playerLp - damage);
        
        interrupted = true; // El daño original (al jugador actual) se cancela
        this.consumeTrap(player, i, card, state);
        break;
      }

      if (triggerEvent === 'on_pokemon_destroyed' && card.efectoId === 'baya_aranja') {
        const { pokemon } = payload;
        console.log('¡Trampa Activada! Baya Aranja Sorpresa: El Pokémon sobrevive.');
        pokemon.isAlive = true;
        // Restaurar un poco de HP si estaba en 0 (ej. le dejamos 100 HP o su HP base)
        pokemon.currentHp = Math.max(100, pokemon.currentHp); 
        interrupted = true; // Se cancela la destrucción
        this.consumeTrap(player, i, card, state);
        break;
      }

      if (triggerEvent === 'after_summon' && card.efectoId === 'agujero_trampa') {
        const { pokemon, row, slotIndex, owner } = payload;
        const playerOwner = owner as 'player1' | 'player2';
        if (pokemon.attack > 500) {
          console.log('¡Trampa Activada! Agujero Trampa: Destruye al Pokémon recién invocado.');
          pokemon.isAlive = false;
          (state[playerOwner] as any)[row][slotIndex] = null;
          state[playerOwner].graveyard.push(pokemon);
          // Opcional: interrumpir algo, aunque aquí la acción ya es reactiva
          this.consumeTrap(player, i, card, state);
          break;
        }
      }
    }
    return interrupted;
  }

  private consumeTrap(player: 'player1' | 'player2', slotIndex: number, card: BattleCard, state: BattleState) {
    card.bocaAbajo = false; // Se revela brevemente
    state[player].rearguard[slotIndex] = null;
    state[player].graveyard.push(card);
  }
  // ─────────────────────────────────────────────────────────────────────────────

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

    // Disparador: Paralizador
    if (this.checkTraps(defenderPlayer, 'on_attack_declared', { attacker })) {
      this.battleState.next({ ...state });
      return; // El ataque fue interrumpido
    }

    const multiplierBase = 1; // sin type advantage en ataque directo

    if (defenderIndex === 'direct') {
      // Ataque directo a los LP cuando no hay bloqueadores
      const directDamage = Math.max(1, attacker.attack);
      
      // Disparador: Manto Espejo
      const damageReflected = this.checkTraps(defenderPlayer, 'before_damage_taken', { damage: directDamage, attacker });
      
      if (!damageReflected) {
        if (defenderPlayer === 'player2') {
          state.rivalLp = Math.max(0, state.rivalLp - directDamage);
        } else {
          state.playerLp = Math.max(0, state.playerLp - directDamage);
        }
      }
      this.checkWinCondition(state);
      this.battleState.next({ ...state });
      return;
    }

    const defender = state[defenderPlayer].vanguard[defenderIndex as number];
    if (!defender || !defender.isAlive) return;

    // Calcular Daño con tabla de efectividad
    const atkType = attacker.types?.[0] ?? 'normal';
    const defType = defender.types?.[0] ?? 'normal';
    const multiplier = this.getDamageMultiplier(atkType, defType);

    if (multiplier !== 1) {
      this.damageFeedback$.next({
        targetPlayer: defenderPlayer,
        targetRow: 'vanguard', // por ahora los ataques son a vanguardia
        targetIndex: defenderIndex as number,
        multiplier,
        attackType: atkType
      });
    }

    const finalAtk = Math.max(1, Math.floor(attacker.attack * multiplier));

    if (defender.battlePosition === 'defensa') {
      const finalDef = Math.floor(defender.defense * multiplier);
      if (finalAtk > finalDef) {
        // Disparador: Baya Aranja Sorpresa
        const saved = this.checkTraps(defenderPlayer, 'on_pokemon_destroyed', { pokemon: defender });
        
        if (!saved) {
          // Daño Perforante
          defender.isAlive = false;
          state[defenderPlayer].vanguard[defenderIndex as number] = null;
          state[defenderPlayer].graveyard.push(defender);
          const overflowDamage = finalAtk - finalDef;
          
          // Disparador: Manto Espejo (sobre el daño perforante)
          const damageReflected = this.checkTraps(defenderPlayer, 'before_damage_taken', { damage: overflowDamage, attacker });
          if (!damageReflected) {
            if (defenderPlayer === 'player2') state.rivalLp = Math.max(0, state.rivalLp - overflowDamage);
            else state.playerLp = Math.max(0, state.playerLp - overflowDamage);
          }
        }
      } else {
        // ATK <= DEF: No pasa nada, 0 daño
      }
    } else {
      // Posición de Ataque (comportamiento por defecto)
      defender.currentHp = Math.max(0, defender.currentHp - finalAtk);
      if (defender.currentHp === 0) {
        // Disparador: Baya Aranja Sorpresa
        const saved = this.checkTraps(defenderPlayer, 'on_pokemon_destroyed', { pokemon: defender });
        if (!saved) {
          defender.isAlive = false;
          state[defenderPlayer].vanguard[defenderIndex as number] = null;
          state[defenderPlayer].graveyard.push(defender);
          // Exceso de daño a LP
          const overflow = finalAtk - defender.hp; // asumimos hp base
          if (overflow > 0) {
            const damageReflected = this.checkTraps(defenderPlayer, 'before_damage_taken', { damage: overflow, attacker });
            if (!damageReflected) {
               if (defenderPlayer === 'player2') state.rivalLp = Math.max(0, state.rivalLp - overflow);
               else state.playerLp = Math.max(0, state.playerLp - overflow);
            }
          }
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
    
    // Disparador: Agujero Trampa (Se verifica si el rival tiene la trampa cuando este jugador invoca)
    const rival = player === 'player1' ? 'player2' : 'player1';
    this.checkTraps(rival, 'after_summon', { pokemon: battleCard, row, slotIndex, owner: player });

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

