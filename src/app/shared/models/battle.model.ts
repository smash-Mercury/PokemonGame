import { GameCard } from './game-card.model';

export type TurnPhase = 'DRAW_PHASE' | 'MAIN_PHASE' | 'BATTLE_PHASE' | 'END_PHASE';

export interface BattleCard extends GameCard {
  currentHp: number;
  isAlive: boolean;
  battlePosition: 'ataque' | 'defensa';
  hasAttacked: boolean;
  turnSummoned: number;
  hasChangedPosition: boolean;
  bocaAbajo?: boolean;
  baseAttack: number;
  temporaryAttackBuff: number;
}

export interface PlayerState {
  playerId: string;
  playerName: string;
  deck: GameCard[];
  hand: GameCard[];
  vanguard: (BattleCard | null)[]; // Fila Frontal (max 3)
  rearguard: (BattleCard | null)[]; // Fila Trasera / Banca (max 3)
  graveyard: GameCard[];
}

export interface BattleState {
  player1: PlayerState; // Jugador Local
  player2: PlayerState; // Rival / Dummy
  currentTurn: 'player1' | 'player2';
  turnPhase: TurnPhase;
  turnNumber: number;
  isGameOver: boolean;
  winner?: 'player1' | 'player2';
  playerLp: number;  // Puntos de vida globales del jugador (inician en 4000)
  rivalLp: number;   // Puntos de vida globales del rival  (inician en 4000)
}
