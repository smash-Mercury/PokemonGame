import { Injectable, inject, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { BattleService } from './battle.service';
import { BattleState, BattleCard } from '../../shared/models/battle.model';

@Injectable({ providedIn: 'root' })
export class AiService implements OnDestroy {
  private battleService = inject(BattleService);
  private stateSub!: Subscription;
  private isActing = false;

  /** Tabla de efectividad (mismo esquema que BattleService) */
  private typeChart: Record<string, Record<string, number>> = {
    'water':    { 'fire': 2, 'grass': 0.5, 'water': 0.5, 'electric': 1 },
    'fire':     { 'grass': 2, 'water': 0.5, 'fire': 0.5, 'electric': 1 },
    'grass':    { 'water': 2, 'fire': 0.5, 'grass': 0.5, 'electric': 1 },
    'electric': { 'water': 2, 'grass': 0.5, 'electric': 0.5, 'fire': 1 },
    'normal':   { 'ghost': 0, 'rock': 0.5, 'steel': 0.5 }
  };

  /** Inicia la escucha del estado. Llamar desde Arena.ngOnInit(). */
  startListening() {
    this.stateSub = this.battleService.state$.subscribe(state => {
      // Disparar el turno de la IA solo una vez por turno cuando le toca
      if (
        state.currentTurn === 'player2' &&
        !state.isGameOver &&
        !this.isActing
      ) {
        this.isActing = true;
        this.playAiTurn(state);
      }

      // Resetear bandera cuando vuelve el turno del jugador
      if (state.currentTurn === 'player1') {
        this.isActing = false;
      }
    });
  }

  stopListening() {
    this.stateSub?.unsubscribe();
    this.isActing = false;
  }

  ngOnDestroy() {
    this.stopListening();
  }

  // ─── Lógica central del turno de la IA ──────────────────────────────────────

  private async playAiTurn(state: BattleState) {
    try {
      // ── DRAW PHASE ──────────────────────────────────────────────────────────
      await this.delay(1200);
      if (this.battleService.currentState.turnPhase === 'DRAW_PHASE') {
        this.battleService.nextPhase(); // DRAW → MAIN
      }

      // ── MAIN PHASE: Invocación estratégica ───────────────────────────────────
      await this.delay(1000);

      const s = this.battleService.currentState;
      const aiOnBoard = s.player2.vanguard.filter(c => c !== null).length
                      + s.player2.rearguard.filter(c => c !== null).length;
      const playerOnBoard = s.player1.vanguard.filter(c => c !== null).length
                          + s.player1.rearguard.filter(c => c !== null).length;
      const aiHasCards = s.player2.hand.length > 0;

      // La IA invoca si tiene cartas en mano
      if (aiHasCards && (aiOnBoard < playerOnBoard || aiOnBoard < 3)) {
        const handCards = [...s.player2.hand];
        s.player2.hand = []; // vaciamos mano temporalmente
        
        for (const card of handCards) {
          // Determinar posición según nuevas reglas
          let position: 'ataque' | 'defensa' = 'ataque';
          if (s.rivalLp < 1500) {
            position = 'defensa'; // Prioridad protegerse
          } else if (card.defense > card.attack) {
            position = 'defensa';
          } else if (card.attack > card.defense && card.attack > 150) {
            position = 'ataque';
          }

          // Buscar espacio vacío en Vanguardia primero
          let placed = false;
          for (let i = 0; i < s.player2.vanguard.length; i++) {
            if (s.player2.vanguard[i] === null) {
              this.battleService.placeCardOnBoard('player2', 'vanguard', i, card, position);
              placed = true;
              await this.delay(800); // Pausa visual por cada invocación
              break;
            }
          }
          // Si no hay en Vanguardia, buscar en Retaguardia
          if (!placed) {
            for (let i = 0; i < s.player2.rearguard.length; i++) {
              if (s.player2.rearguard[i] === null) {
                this.battleService.placeCardOnBoard('player2', 'rearguard', i, card, position);
                placed = true;
                await this.delay(800);
                break;
              }
            }
          }
          
          if (!placed) {
            s.player2.hand.push(card); // Tablero lleno
          }
        }
      }

      // ── MAIN PHASE: Cambio de posiciones estratégicas ────────────────────────
      const s2 = this.battleService.currentState;
      for (let i = 0; i < s2.player2.vanguard.length; i++) {
        const card = s2.player2.vanguard[i];
        if (!card || !card.isAlive || card.turnSummoned === s2.turnNumber || card.hasChangedPosition) continue;
        
        if (card.battlePosition === 'defensa' && card.attack > card.defense && s2.rivalLp >= 1500) {
          this.battleService.changeBattlePosition('player2', 'vanguard', i, 'ataque');
          await this.delay(600);
        } else if (card.battlePosition === 'ataque' && (s2.rivalLp < 1500 || card.defense > card.attack)) {
          this.battleService.changeBattlePosition('player2', 'vanguard', i, 'defensa');
          await this.delay(600);
        }
      }

      if (this.battleService.currentState.turnPhase === 'MAIN_PHASE') {
        this.battleService.nextPhase(); // MAIN → BATTLE
      }

      // ── BATTLE PHASE: Atacar ─────────────────────────────────────────────────
      await this.delay(1000);

      const freshState = this.battleService.currentState;
      const aiVanguard = freshState.player2.vanguard;

      for (let attackerIdx = 0; attackerIdx < aiVanguard.length; attackerIdx++) {
        const attacker = aiVanguard[attackerIdx];
        if (!attacker || !attacker.isAlive || attacker.hasAttacked || attacker.battlePosition === 'defensa') continue;

        // Re-evaluar el estado actual del enemigo para cada atacante
        const enemyVanguard = this.battleService.currentState.player1.vanguard;
        const aliveEnemies = enemyVanguard
          .map((card, idx) => ({ card, idx }))
          .filter(d => d.card && d.card.isAlive);

        if (aliveEnemies.length === 0) {
          // Prioridad 1: Ataque Directo
          this.battleService.executeAttack(attackerIdx, 'direct', 'player2');
          await this.delay(1000);
          continue;
        }

        // Prioridad 2: Matar al débil
        const weakEnemies = aliveEnemies.filter(d => {
          const enemy = d.card!;
          if (enemy.battlePosition === 'ataque') return enemy.attack < attacker.attack;
          return enemy.defense < attacker.attack; // Para defensa, el ATK de la IA debe superar la DEF enemiga
        });

        if (weakEnemies.length > 0) {
          // Atacar al que tenga menos HP (dentro de los débiles)
          weakEnemies.sort((a, b) => a.card!.currentHp - b.card!.currentHp);
          this.battleService.executeAttack(attackerIdx, weakEnemies[0].idx, 'player2');
          await this.delay(1000);
        } else {
          // Prioridad 3: Auto-preservación
          // No hay enemigos débiles. Todos tienen ATK >= nuestro ATK (o DEF >= nuestro ATK).
          // La IA decide NO atacar para evitar morir inútilmente.
          attacker.hasAttacked = true; // Marcar como procesado para no reevaluar
        }
      }

      if (this.battleService.currentState.turnPhase === 'BATTLE_PHASE') {
        this.battleService.nextPhase(); // BATTLE -> END
      }

      // ── END PHASE ────────────────────────────────────────────────────────────
      await this.delay(800);
      if (this.battleService.currentState.turnPhase === 'END_PHASE') {
        this.battleService.nextPhase(); // END -> DRAW (Turno del jugador)
      }

    } catch (error) {
      console.error('Error crítico en el turno de la IA:', error);
    } finally {
      // Prevención de congelamiento (Fail-safe)
      let finalState = this.battleService.currentState;
      // Si después de todo, seguimos atrapados en el turno de la IA y no es Game Over, forzamos la salida.
      let maxTries = 10;
      while (finalState.currentTurn === 'player2' && !finalState.isGameOver && maxTries > 0) {
        console.warn('Fail-safe: Forzando siguiente fase para terminar el turno de la IA.');
        this.battleService.nextPhase();
        finalState = this.battleService.currentState;
        maxTries--;
      }
      this.isActing = false;
    }
  }

  private getMultiplier(atkType: string, defType: string): number {
    return this.typeChart[atkType]?.[defType] ?? 1;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
