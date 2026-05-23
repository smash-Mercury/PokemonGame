export interface GameCard {
  id: number;
  name: string;
  image: string;
  types: string[];
  hp: number;
  attack: number;
  defense: number;
  specialAbility: string;
  rarity: string;
  isUnlocked?: boolean;
}
