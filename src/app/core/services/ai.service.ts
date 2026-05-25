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
    // ── DRAW PHASE ──────────────────────────────────────────────────────────
    await this.delay(1200);
    this.battleService.nextPhase(); // DRAW → MAIN

    // ── MAIN PHASE: Invocación estratégica ───────────────────────────────────
    await this.delay(1000);

    const s = this.battleService.currentState;
    const aiOnBoard = s.player2.vanguard.filter(c => c !== null).length
                    + s.player2.rearguard.filter(c => c !== null).length;
    const playerOnBoard = s.player1.vanguard.filter(c => c !== null).length
                        + s.player1.rearguard.filter(c => c !== null).length;
    const aiHasCards = s.player2.hand.length > 0;

    // La IA invoca si: tiene cartas en mano Y (está en desventaja numérica O tiene pocas piezas)
    if (aiHasCards && (aiOnBoard < playerOnBoard || aiOnBoard < 3)) {
      // Invocación inteligente de todas las cartas posibles de la mano
      const handCards = [...s.player2.hand];
      s.player2.hand = []; // vaciamos mano, las colocaremos
      
      for (const card of handCards) {
        // Determinar posición
        let position: 'ataque' | 'defensa' = 'ataque';
        if (card.defense > card.attack || s.rivalLp < 1000) {
          position = 'defensa';
        }

        // Buscar espacio vacío (Vanguardia primero, luego Retaguardia)
        let placed = false;
        for (let i = 0; i < s.player2.vanguard.length; i++) {
          if (s.player2.vanguard[i] === null) {
            this.battleService.placeCardOnBoard('player2', 'vanguard', i, card, position);
            placed = true;
            break;
          }
        }
        if (!placed) {
          for (let i = 0; i < s.player2.rearguard.length; i++) {
            if (s.player2.rearguard[i] === null) {
              this.battleService.placeCardOnBoard('player2', 'rearguard', i, card, position);
              placed = true;
              break;
            }
          }
        }
        
        // Si no pudo colocarla (tablero lleno), devolver a la mano
        if (!placed) {
          s.player2.hand.push(card);
        }
      }
    }

    this.battleService.nextPhase(); // MAIN → BATTLE

    // ── BATTLE PHASE: Atacar ─────────────────────────────────────────────────
    await this.delay(1200);

    const freshState = this.battleService.currentState;
    const aiVanguard     = freshState.player2.vanguard;
    const enemyVanguard  = freshState.player1.vanguard;
    const enemyHasCards  = enemyVanguard.some(c => c !== null && c.isAlive);

    for (let attackerIdx = 0; attackerIdx < aiVanguard.length; attackerIdx++) {
      const attacker = aiVanguard[attackerIdx];
      if (!attacker || !attacker.isAlive) continue;

      if (!enemyHasCards) {
        // Ataque directo a los LP del jugador
        this.battleService.executeAttack(attackerIdx, 'direct', 'player2');
      } else {
        const defenderIdx = this.chooseBestTarget(attacker, enemyVanguard);
        if (defenderIdx === -1) continue;
        this.battleService.executeAttack(attackerIdx, defenderIdx, 'player2');
      }

      await this.delay(700);
    }

    // ── END PHASE ────────────────────────────────────────────────────────────
    await this.delay(800);
    this.battleService.nextPhase();
  }

  // ─── Decisión de objetivo ────────────────────────────────────────────────────

  private chooseBestTarget(
    attacker: BattleCard,
    defenders: (BattleCard | null)[]
  ): number {
    const alive = defenders
      .map((card, idx) => ({ card, idx }))
      .filter(d => d.card && d.card.isAlive);

    if (alive.length === 0) return -1;

    const atkType = attacker.types?.[0]?.toLowerCase() ?? 'normal';

    // Buscar objetivo Súper Efectivo (x2)
    const superEffective = alive.find(d => {
      const defType = d.card!.types?.[0]?.toLowerCase() ?? 'normal';
      return this.getMultiplier(atkType, defType) >= 2;
    });
    if (superEffective) return superEffective.idx;

    // Si no, atacar al de menor HP
    alive.sort((a, b) => a.card!.currentHp - b.card!.currentHp);
    return alive[0].idx;
  }

  private getMultiplier(atkType: string, defType: string): number {
    return this.typeChart[atkType]?.[defType] ?? 1;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
