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
    // ── DRAW PHASE: esperar 1s y pasar ──────────────────────────────────────
    await this.delay(1200);
    this.battleService.nextPhase(); // DRAW → MAIN

    // ── MAIN PHASE: llenar huecos en Vanguardia desde Retaguardia ───────────
    await this.delay(1000);
    this.battleService.fillVanguardFromRearguard('player2');
    this.battleService.nextPhase(); // MAIN → BATTLE

    // ── BATTLE PHASE: atacar con cada carta de la Vanguardia ────────────────
    await this.delay(1200);

    const freshState = this.battleService.currentState;
    const aiVanguard   = freshState.player2.vanguard;
    const enemyVanguard = freshState.player1.vanguard;

    for (let attackerIdx = 0; attackerIdx < aiVanguard.length; attackerIdx++) {
      const attacker = aiVanguard[attackerIdx];
      if (!attacker || !attacker.isAlive) continue;

      // Elegir el mejor objetivo: primero Súper Efectivo, si no, menor HP
      const defenderIdx = this.chooseBestTarget(attacker, enemyVanguard);
      if (defenderIdx === -1) continue;

      this.battleService.executeAttack(attackerIdx, defenderIdx, 'player2');
      await this.delay(800); // Pausa entre cada ataque para que sea legible
    }

    // ── END PHASE: terminar turno ────────────────────────────────────────────
    await this.delay(800);
    this.battleService.nextPhase(); // BATTLE → END → turno de Player1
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
