import { CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { SupabaseService } from '../services/supabase';

export const authGuard: CanActivateFn = async (route, state) => {
  console.log("Guard: Verificando acceso...");
  const supabaseService = inject(SupabaseService);
  const router = inject(Router);

  try {
    console.log("Guard: Solicitando getSession()...");
    const { data: { session }, error } = await supabaseService.client.auth.getSession();
    
    if (error) {
        console.error("Guard: Error en Supabase al obtener la sesión", error);
        return router.parseUrl('/login');
    }

    if (session) {
      console.log("Guard: Sesión válida encontrada. Permitiendo el paso.");
      return true;
    }
    
    console.log("Guard: No hay sesión activa. Redirigiendo a /login...");
    return router.parseUrl('/login');
  } catch (err) {
      console.error("Guard: Excepción inesperada en la validación de sesión:", err);
      return router.parseUrl('/login');
  }
};
