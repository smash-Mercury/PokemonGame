import { Injectable } from '@angular/core';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';
import { BehaviorSubject, Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class SupabaseService {
  private supabase: SupabaseClient;
  private _currentUser = new BehaviorSubject<User | null>(null);

  constructor() {
    this.supabase = createClient(environment.supabaseUrl, environment.supabaseKey);
    this.setupAuthListener();
  }

  get currentUser(): Observable<User | null> {
    return this._currentUser.asObservable();
  }

  private setupAuthListener() {
    this.supabase.auth.getSession().then(({ data: { session } }) => {
      this._currentUser.next(session?.user ?? null);
    });

    this.supabase.auth.onAuthStateChange((event, session) => {
      this._currentUser.next(session?.user ?? null);
    });
  }

  async signUp(email: string, password: string, username: string) {
    const { data, error } = await this.supabase.auth.signUp({
      email,
      password,
      options: {
        data: { username } // Guardado en user_metadata para acceso posterior
      }
    });
    
    if (error) throw error;
    
    if (data.user) {
      const { error: profileError } = await this.supabase
        .from('usuarios')
        .insert([{ id: data.user.id, email, username }]);
        
      if (profileError) {
        // No crítico: el upsert en saveDeck lo reparará al primer guardado
        console.warn('Perfil no creado en registro (se creará al guardar mazo):', profileError.message);
      }
    }
    
    return data;
  }

  async signIn(email: string, password: string) {
    const { data, error } = await this.supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
    return data;
  }

  async resetPasswordForEmail(email: string) {
    const { error } = await this.supabase.auth.resetPasswordForEmail(email);
    if (error) throw error;
  }

  async signOut() {
    const { error } = await this.supabase.auth.signOut();
    if (error) throw error;
  }

  async saveDeck(cartasIds: number[]) {
    const user = this._currentUser.getValue();
    if (!user) throw new Error('Usuario no autenticado');

    // PASO 1: Garantizar que el perfil del usuario existe en 'usuarios'.
    // Esto resuelve el error FK: "Key is not present in table usuarios".
    // Si ya existe, ON CONFLICT DO NOTHING lo ignora de forma segura.
    const { error: profileError } = await this.supabase
      .from('usuarios')
      .upsert(
        {
          id: user.id,
          email: user.email ?? '',
          username: user.user_metadata?.['username'] ?? user.email?.split('@')[0] ?? 'Jugador',
        },
        { onConflict: 'id', ignoreDuplicates: true }
      );

    if (profileError) {
      console.warn('No se pudo crear/verificar perfil en usuarios:', profileError.message);
      // No lanzamos error aquí; la FK podría ya existir y el warning es suficiente.
    }

    // PASO 2: Guardar o actualizar el mazo con upsert inteligente.
    const { data: existing } = await this.supabase
      .from('mazos_guardados')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (existing) {
      const { error } = await this.supabase
        .from('mazos_guardados')
        .update({ cartas: cartasIds })
        .eq('user_id', user.id);
      if (error) throw error;
    } else {
      const { error } = await this.supabase
        .from('mazos_guardados')
        .insert([{ user_id: user.id, cartas: cartasIds }]);
      if (error) throw error;
    }
  }

  get client(): SupabaseClient {
    return this.supabase;
  }
}
