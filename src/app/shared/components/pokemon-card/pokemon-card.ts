import { Component, Input, HostListener } from '@angular/core';
import { CommonModule, TitleCasePipe } from '@angular/common';
import { GameCard } from '../../models/game-card.model';

@Component({
  selector: 'app-pokemon-card',
  standalone: true,
  imports: [CommonModule, TitleCasePipe],
  templateUrl: './pokemon-card.html',
  styleUrl: './pokemon-card.css'
})
export class PokemonCard {
  @Input({ required: true }) card!: GameCard;
  @Input() player?: string;
  @Input() forceFaceUp = false;
  @Input() isHandCard = false;

  rotateX = 0;
  rotateY = 0;
  glareX = 50;
  glareY = 50;
  glareOpacity = 0;
  isHovered = false;

  getTypeColor(type: string): string {
    const colors: Record<string, string> = {
      normal: '#A8A77A', fire: '#EE8130', water: '#6390F0', electric: '#F7D02C',
      grass: '#7AC74C', ice: '#96D9D6', fighting: '#C22E28', poison: '#A33EA1',
      ground: '#E2BF65', flying: '#A98FF3', psychic: '#F95587', bug: '#A6B91A',
      rock: '#B6A136', ghost: '#735797', dragon: '#6F35FC', dark: '#705746',
      steel: '#B7B7CE', fairy: '#D685AD'
    };
    return colors[type.toLowerCase()] || '#777';
  }

  // Valores OKLCH de alta luminosidad para acentos y neón
  getTypeOklch(type: string): string {
    const tipo = this.card.tipoCarta || 'pokemon';
    if (tipo === 'ayuda') return 'oklch(0.7 0.2 160)'; // Turquesa
    if (tipo === 'trampa') return 'oklch(0.5 0.25 320)'; // Magenta

    const oklchColors: Record<string, string> = {
      fire: 'oklch(0.7 0.25 25)',     // Rojo vibrante
      water: 'oklch(0.7 0.2 240)',    // Azul vibrante
      grass: 'oklch(0.75 0.25 140)',  // Verde vibrante
      electric: 'oklch(0.85 0.23 95)', // Amarillo vibrante
      psychic: 'oklch(0.65 0.28 340)', // Rosa/Fucsia
      poison: 'oklch(0.6 0.25 310)',   // Morado vibrante
      dragon: 'oklch(0.55 0.25 280)',  // Indigo
      fairy: 'oklch(0.75 0.22 350)',   // Rosa neón
      normal: 'oklch(0.75 0.05 90)',   // Gris neutro
      fighting: 'oklch(0.6 0.2 30)',   // Café/Rojo oscuro
      flying: 'oklch(0.75 0.15 250)',  // Celeste
      ground: 'oklch(0.75 0.15 75)',   // Arena
      rock: 'oklch(0.7 0.12 85)',      // Roca
      bug: 'oklch(0.75 0.2 110)',      // Bicho verde-lima
      ghost: 'oklch(0.5 0.15 290)',    // Púrpura fantasma
      steel: 'oklch(0.75 0.05 240)',   // Metalizado
      ice: 'oklch(0.8 0.15 200)',      // Hielo cian
      dark: 'oklch(0.4 0.08 20)'       // Oscuro
    };
    return oklchColors[type.toLowerCase()] || 'oklch(0.7 0.15 150)';
  }

  getPastelBgColor(type: string): string {
    const tipo = this.card.tipoCarta || 'pokemon';
    if (tipo === 'ayuda') return '#ccffec'; // Esmeralda pastel
    if (tipo === 'trampa') return '#ebd4f4'; // Morado pastel

    const pastelColors: Record<string, string> = {
      fire: '#ffcccc',
      water: '#cce5ff',
      grass: '#d4edda',
      electric: '#fff3cd',
      psychic: '#e8daef',
      poison: '#e2d5ec',
      ghost: '#dcd0e6',
      normal: '#f5f5f5',
      flying: '#e6f2ff',
      bug: '#eaf4d3',
      ground: '#fdf1d6',
      rock: '#ebe7d9',
      fighting: '#f8d7da',
      ice: '#e0f7fa',
      dragon: '#dadaff',
      dark: '#d6d6d6',
      steel: '#e2e8f0',
      fairy: '#fce4ec'
    };
    return pastelColors[type.toLowerCase()] || '#f5f5f5';
  }

  getFlavorText(): string {
    const tipo = this.card.tipoCarta || 'pokemon';
    if (tipo === 'ayuda') return 'Magia: Altera el campo de batalla a tu favor.';
    if (tipo === 'trampa') return 'Trampa: Sorprende a tu rival con efectos inesperados.';
    
    const safeTypes = this.card.types || ['normal'];
    const typesStr = safeTypes.map(t => t.toUpperCase()).join(' / ');
    return `Un Pokémon de tipo ${typesStr} muy hábil y respetado en el campo de batalla.`;
  }

  get isBocaAbajo(): boolean {
    if (this.forceFaceUp || this.isHandCard) return false;
    const isDown = (this.card as any).bocaAbajo ?? false;
    // Si es propia, NO renderizar el reverso bajo ninguna circunstancia
    if (this.player === 'p1') return false;
    return isDown;
  }

  get isPropiaSeteada(): boolean {
    return ((this.card as any).bocaAbajo ?? false) && this.player === 'p1';
  }

  @HostListener('mousemove', ['$event'])
  onMouseMove(event: MouseEvent) {
    const cardEl = event.currentTarget as HTMLElement;
    const rect = cardEl.getBoundingClientRect();
    
    // Posición del cursor relativa a la carta
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    // Normalizado de -0.5 a 0.5
    const px = (x / rect.width) - 0.5;
    const py = (y / rect.height) - 0.5;

    // Inclinación máxima de 25 grados
    this.rotateX = -py * 25;
    this.rotateY = px * 25;

    // Posición del brillo glare en porcentaje
    this.glareX = (x / rect.width) * 100;
    this.glareY = (y / rect.height) * 100;
    this.glareOpacity = 0.5;
    this.isHovered = true;
  }

  @HostListener('mouseleave')
  onMouseLeave() {
    this.rotateX = 0;
    this.rotateY = 0;
    this.glareOpacity = 0;
    this.isHovered = false;
  }
}
