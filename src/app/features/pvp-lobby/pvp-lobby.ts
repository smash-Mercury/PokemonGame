import { Component, OnInit, inject, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { PvpMatchService, MatchState } from '../../core/services/pvp-match.service';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-pvp-lobby',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  templateUrl: './pvp-lobby.html',
  styleUrl: './pvp-lobby.css'
})
export class PvpLobby implements OnInit, OnDestroy {
  private pvpService = inject(PvpMatchService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  
  public hasValidDeck = false;
  public loadingDeck = true;
  public errorMessage = '';
  
  public state: MatchState = 'IDLE';
  public roomCode = '';
  public joinCode = '';
  
  private stateSub?: Subscription;

  ngOnInit() {
    this.checkDeck();
    this.stateSub = this.pvpService.matchState$.subscribe(state => {
      this.state = state;
      if (state === 'READY') {
        this.router.navigate(['/arena-pvp']);
      }
    });
  }

  ngOnDestroy() {
    this.stateSub?.unsubscribe();
  }

  async checkDeck() {
    this.loadingDeck = true;
    console.log('Iniciando validación de mazo...');
    
    try {
      const mazo = await this.pvpService.fetchMyDeck();
      console.log('Mazo recuperado:', mazo);
      
      if (mazo && mazo.length === 20) {
        console.log('Mazo válido (20 cartas). Redirigiendo al Lobby...');
        this.hasValidDeck = true;
      } else {
        throw new Error('Mazo incompleto');
      }
    } catch (error: any) {
      console.error('Error al validar el mazo:', error);
      this.hasValidDeck = false;
      this.errorMessage = 'Necesitas un mazo válido de 20 cartas para jugar PvP.';
      // En vez de redirigir forzosamente, la UI ya muestra el botón "Armar Mazo Ahora" en este estado.
    } finally {
      this.loadingDeck = false;
      this.cdr.detectChanges();
    }
  }

  async hostGame() {
    this.errorMessage = '';
    try {
      this.roomCode = await this.pvpService.createRoom();
    } catch (e: any) {
      this.errorMessage = 'Error al crear la sala: ' + e.message;
    }
  }

  async joinGame() {
    this.errorMessage = '';
    if (!this.joinCode || this.joinCode.length !== 5) {
      this.errorMessage = 'Ingresa un código válido de 5 caracteres.';
      return;
    }
    
    try {
      await this.pvpService.joinRoom(this.joinCode);
      this.roomCode = this.joinCode.toUpperCase();
    } catch (e: any) {
      this.errorMessage = 'Error al unirse a la sala: ' + e.message;
    }
  }

  cancel() {
    this.pvpService.leaveRoom();
    this.roomCode = '';
    this.joinCode = '';
    this.errorMessage = '';
  }
}
