import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BattleService } from '../../core/services/battle.service';
import { BattleState, BattleCard, TurnPhase } from '../../shared/models/battle.model';
import { PokemonCard } from '../../shared/components/pokemon-card/pokemon-card';
import { PokeapiService } from '../../core/services/pokeapi';

@Component({
  selector: 'app-arena',
  standalone: true,
  imports: [CommonModule, PokemonCard],
  templateUrl: './arena.html',
  styleUrl: './arena.css'
})
export class Arena implements OnInit {
  public battleService = inject(BattleService);
  private pokeapi = inject(PokeapiService);
  
  public state!: BattleState;
  public loading = true;
  
  public selectedAttackerIndex: number | null = null;

  async ngOnInit() {
    this.battleService.state$.subscribe(state => {
      this.state = state;
    });

    // Cargar 2 mazos aleatorios (Jugador y Rival) usando IDs permitidos (1-251)
    const playerDeckIds = [1, 4, 7, 25, 94]; 
    const enemyDeckIds = [150, 143, 133, 39, 65];

    try {
      const playerDeck = await Promise.all(playerDeckIds.map(id => this.pokeapi.getPokemonCard(id)));
      const enemyDeck = await Promise.all(enemyDeckIds.map(id => this.pokeapi.getPokemonCard(id)));
      
      this.battleService.startGame(playerDeck, enemyDeck);
    } catch (e) {
      console.error('Error cargando mazos para la arena', e);
    } finally {
      this.loading = false;
    }
  }

  nextPhase() {
    this.selectedAttackerIndex = null;
    this.battleService.nextPhase();
  }

  selectAttacker(index: number, card: BattleCard | null) {
    if (this.state.currentTurn !== 'player1' || this.state.turnPhase !== 'BATTLE_PHASE') return;
    if (!card || !card.isAlive) return;
    this.selectedAttackerIndex = index;
  }

  selectDefender(index: number, card: BattleCard | null) {
    if (this.state.currentTurn !== 'player1' || this.state.turnPhase !== 'BATTLE_PHASE') return;
    if (this.selectedAttackerIndex === null) return;
    if (!card || !card.isAlive) return;

    this.battleService.executeAttack(this.selectedAttackerIndex, index);
    this.selectedAttackerIndex = null;
  }

  getPhaseName(phase: TurnPhase): string {
    const names = {
      'DRAW_PHASE': 'Fase de Robo',
      'MAIN_PHASE': 'Fase Principal',
      'BATTLE_PHASE': 'Fase de Batalla',
      'END_PHASE': 'Fase Final'
    };
    return names[phase] || phase;
  }

  // Utilidad para calcular porcentaje de HP
  getHpPercentage(card: BattleCard): number {
    return (card.currentHp / card.hp) * 100;
  }

  getHpColor(percentage: number): string {
    if (percentage > 50) return '#00ff00';
    if (percentage > 20) return '#ffe600';
    return '#ff004d';
  }
}
