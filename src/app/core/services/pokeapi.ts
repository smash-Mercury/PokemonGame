import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { LocalDbService } from './local-db';
import { GameCard } from '../../shared/models/game-card.model';
import { MOCK_MAGIC_TRAP_CARDS } from '../../shared/data/mock-cards.data';

@Injectable({
  providedIn: 'root'
})
export class PokeapiService {
  private http = inject(HttpClient);
  private localDb = inject(LocalDbService);
  private baseUrl = 'https://pokeapi.co/api/v2';

  async getPokemonCard(idOrName: string | number): Promise<GameCard> {
    await this.localDb.initDb();
    
    if (typeof idOrName === 'number') {
      if (idOrName >= 1000) {
        const mockCard = MOCK_MAGIC_TRAP_CARDS.find(c => c.id === idOrName);
        if (mockCard) return mockCard;
      }
      
      if (idOrName < 1 || (idOrName > 905 && idOrName < 1000)) {
        throw new Error('Solo se permiten Pokémon hasta la Generación 8 (IDs 1-905).');
      }
      const cached = this.getCachedCard(idOrName);
      if (cached) return cached;
    }

    try {
      const response: any = await firstValueFrom(this.http.get(`${this.baseUrl}/pokemon/${idOrName}`));
      
      // Restricción secundaria por si buscan por nombre y el ID es mayor a 905
      if (response.id > 905 && response.id < 1000) {
         throw new Error(`El Pokémon ${response.name} (ID: ${response.id}) no está permitido. Solo hasta Gen 8.`);
      }

      const card = this.transformToGameCard(response);
      
      this.cacheCard(card);
      return card;
    } catch (error) {
      console.error(`Error fetching pokemon ${idOrName}:`, error);
      throw error;
    }
  }

  private transformToGameCard(data: any): GameCard {
    const hpStat = data.stats.find((s: any) => s.stat.name === 'hp').base_stat;
    const attackStat = data.stats.find((s: any) => s.stat.name === 'attack').base_stat;
    const defenseStat = data.stats.find((s: any) => s.stat.name === 'defense').base_stat;
    const specialAbility = data.abilities.length > 0 ? data.abilities[0].ability.name : 'Ninguna';
    
    // Reglas del juego para transformar stats
    const gameHp = hpStat * 10;
    const gameAttack = attackStat * 5;
    const gameDefense = defenseStat * 5;
    const totalStats = hpStat + attackStat + defenseStat;
    
    let rarity = 'Común';
    if (totalStats > 300) rarity = 'Legendaria';
    else if (totalStats > 220) rarity = 'Rara';
    else if (totalStats > 150) rarity = 'Poco Común';

    return {
      id: data.id,
      name: data.name,
      image: data.sprites.other['official-artwork'].front_default || data.sprites.front_default,
      types: data.types.map((t: any) => t.type.name),
      hp: gameHp,
      attack: gameAttack,
      defense: gameDefense,
      specialAbility: specialAbility,
      rarity: rarity,
      isUnlocked: true // Provisional para pruebas
    };
  }

  private getCachedCard(id: number): GameCard | null {
    try {
      const db = this.localDb.database;
      const res = db.exec(`SELECT datos_carta FROM cache_cartas WHERE pokemon_id = ${id}`);
      if (res.length > 0 && res[0].values.length > 0) {
        return JSON.parse(res[0].values[0][0] as string) as GameCard;
      }
    } catch (e) {}
    return null;
  }

  private cacheCard(card: GameCard) {
    try {
      const db = this.localDb.database;
      db.run(
        'INSERT OR REPLACE INTO cache_cartas (pokemon_id, datos_carta) VALUES (?, ?)',
        [card.id, JSON.stringify(card)]
      );
      this.localDb.saveToLocalStorage();
    } catch (e) {
      console.error('Error guardando en caché', e);
    }
  }
}
