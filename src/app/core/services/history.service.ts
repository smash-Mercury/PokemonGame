import { Injectable } from '@angular/core';
import { SupabaseService } from './supabase';
import { GameCard } from '../../shared/models/game-card.model';

export interface PartidaHistorial {
  id: number;
  partida_id: string;
  user_id: string;
  tipo_partida: string;
  oponente: string;
  resultado: string;
  cartas_utilizadas: GameCard[];
}

@Injectable({
  providedIn: 'root'
})
export class HistoryService {
  constructor(private supabase: SupabaseService) {}

  async getHistorial(): Promise<PartidaHistorial[]> {
    const session = await this.supabase.client.auth.getSession();
    const user = session.data.session?.user;
    
    if (!user) {
      throw new Error('Usuario no autenticado');
    }

    const { data, error } = await this.supabase.client
      .from('historial_resultados')
      .select('*')
      .eq('user_id', user.id)
      .order('id', { ascending: false });

    if (error) {
      console.error('Error obteniendo historial:', error);
      throw error;
    }

    return data as PartidaHistorial[];
  }
}
