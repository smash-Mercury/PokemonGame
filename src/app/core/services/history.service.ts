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
  cartas_oponente?: GameCard[];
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

  async guardarResultadoPartida(datosPartida: Omit<PartidaHistorial, 'id'>): Promise<void> {
    try {
      // Función ayudante para mapear arreglos de cartas preservando propiedades clave
      const mapCartas = (cartas: any[]) => Array.isArray(cartas) 
        ? cartas.map(c => ({
            id: c.id,
            name: c.name,
            hp: c.hp,
            attack: c.attack,
            defense: c.defense,
            tipoCarta: c.tipoCarta,
            image: c.image,
            specialAbility: c.specialAbility,
            types: c.types
          }))
        : [];

      const payloadLimpio = {
        partida_id: datosPartida.partida_id ? String(datosPartida.partida_id) : null,
        user_id: String(datosPartida.user_id || ''),
        tipo_partida: String(datosPartida.tipo_partida || ''),
        oponente: String(datosPartida.oponente || ''),
        resultado: String(datosPartida.resultado || ''),
        cartas_utilizadas: mapCartas(datosPartida.cartas_utilizadas),
        cartas_oponente: mapCartas(datosPartida.cartas_oponente || [])
      };

      console.log('Intentando guardar partida en Supabase. Payload limpio:', payloadLimpio);

      const { data, error } = await this.supabase.client
        .from('historial_resultados')
        .insert([payloadLimpio]);

      if (error) {
        console.error('Error de Supabase al guardar la partida:', error);
        throw error;
      }
      
      console.log('Resultado de la partida guardado en el historial con éxito. Data:', data);
    } catch (e) {
      console.error('Error procesando el guardado de la partida (catch block):', e);
      // No re-lanzamos el error para evitar romper el flujo del juego
    }
  }
}
