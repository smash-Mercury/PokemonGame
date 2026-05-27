import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase';
import { RealtimeChannel } from '@supabase/supabase-js';
import { BehaviorSubject, Observable } from 'rxjs';
import { GameCard } from '../../shared/models/game-card.model';

export type MatchState = 'IDLE' | 'WAITING_FOR_OPPONENT' | 'CONNECTING' | 'EXCHANGING_DECKS' | 'READY' | 'DISCONNECTED';

@Injectable({
  providedIn: 'root'
})
export class PvpMatchService {
  private supabase = inject(SupabaseService);
  public channel: RealtimeChannel | null = null;
  
  private _matchState = new BehaviorSubject<MatchState>('IDLE');
  public matchState$ = this._matchState.asObservable();
  
  public currentRoomId: string | null = null;
  public isHost = false;
  
  public opponentDeck: GameCard[] = [];
  public myDeckIds: number[] = []; // IDs from DB

  constructor() {}

  async createRoom(): Promise<string> {
    const user = await this.getCurrentUser();
    this.isHost = true;
    this.currentRoomId = this.generateRoomCode();
    
    this._matchState.next('CONNECTING');
    await this.joinChannel(this.currentRoomId, user.id, user.username || user.email);
    this._matchState.next('WAITING_FOR_OPPONENT');
    
    return this.currentRoomId;
  }

  async joinRoom(roomId: string): Promise<boolean> {
    const user = await this.getCurrentUser();
    this.isHost = false;
    this.currentRoomId = roomId.toUpperCase();
    
    this._matchState.next('CONNECTING');
    await this.joinChannel(this.currentRoomId, user.id, user.username || user.email);
    
    // We send our deck to the host immediately upon joining
    this.sendDeck(this.myDeckIds);
    this._matchState.next('EXCHANGING_DECKS');
    return true;
  }

  private async joinChannel(roomId: string, userId: string, username: string) {
    if (this.channel) {
      this.supabase.client.removeChannel(this.channel);
    }

    this.channel = this.supabase.client.channel(`room_${roomId}`, {
      config: {
        presence: { key: userId },
      },
    });

    this.channel
      .on('presence', { event: 'sync' }, () => {
        const state = this.channel?.presenceState();
        if (!state) return;
        
        const connectedUsers = Object.keys(state).length;
        console.log('Usuarios en la sala:', connectedUsers);
        
        if (this.isHost && connectedUsers === 2 && this._matchState.value === 'WAITING_FOR_OPPONENT') {
          // Both users are here. Guest will send their deck. Host waits for it.
          this._matchState.next('EXCHANGING_DECKS');
        } else if (this._matchState.value === 'READY' && connectedUsers < 2) {
          // Oponente se desconectó
          this._matchState.next('DISCONNECTED');
        }
      })
      .on('presence', { event: 'leave' }, ({ key, leftPresences }) => {
        console.log('Usuario desconectado:', key);
        if (this._matchState.value === 'READY') {
          this._matchState.next('DISCONNECTED');
        }
      })
      .on('broadcast', { event: 'exchange_deck' }, ({ payload }) => {
        console.log('Mazo recibido del oponente:', payload.deckIds);
        this.opponentDeckIdsReceived(payload.deckIds);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await this.channel?.track({ user: username, online_at: new Date().toISOString() });
        }
      });
  }

  private sendDeck(deckIds: number[]) {
    if (!this.channel) return;
    this.channel.send({
      type: 'broadcast',
      event: 'exchange_deck',
      payload: { deckIds }
    });
  }

  private opponentDeckIdsReceived(deckIds: number[]) {
    // Para simplificar el paso de DB a GameCard, 
    // en Arena se hidratarán los IDs usando la PokeAPI,
    // o podemos guardar los IDs y que Arena se encargue.
    // Guardaremos los IDs en el servicio para que PvpArenaComponent los use.
    this.opponentDeckIds = deckIds;
    
    if (this.isHost) {
      // Host recibe el mazo del guest, y responde con el suyo
      this.sendDeck(this.myDeckIds);
    }
    
    // Ambos están listos
    this._matchState.next('READY');
  }

  public opponentDeckIds: number[] = [];

  private generateRoomCode(): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let result = '';
    for (let i = 0; i < 5; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  }

  private async getCurrentUser(): Promise<any> {
    const { data: { session } } = await this.supabase.client.auth.getSession();
    if (!session) throw new Error('No autenticado');
    return session.user;
  }

  public async fetchMyDeck(): Promise<number[]> {
    const user = await this.getCurrentUser();
    const { data, error } = await this.supabase.client
      .from('mazos_guardados')
      .select('cartas')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) throw error;
    if (!data || !data.cartas || data.cartas.length !== 20) {
      throw new Error('Mazo inválido o incompleto');
    }
    
    this.myDeckIds = data.cartas;
    return this.myDeckIds;
  }

  public leaveRoom() {
    if (this.channel) {
      this.supabase.client.removeChannel(this.channel);
      this.channel = null;
    }
    this.currentRoomId = null;
    this._matchState.next('IDLE');
  }
}
