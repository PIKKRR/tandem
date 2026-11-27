import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { Couple, EventPayload, EventSeries, Occurrence, OccurrenceQuery } from './models';
import {
  OfflineService,
  isOfflineError,
} from './offline.service';
import { RefreshService } from './refresh.service';

const API = '/api';

@Injectable({ providedIn: 'root' })
export class EventService {
  private http = inject(HttpClient);
  private refreshService = inject(RefreshService);
  private offline = inject(OfflineService);

  async listEvents(): Promise<EventSeries[]> {
    try {
      const events = await firstValueFrom(
        this.http.get<EventSeries[]>(`${API}/events/`),
      );
      this.offline.markOnline();
      return events;
    } catch (error) {
      if (!isOfflineError(error)) throw error;
      this.offline.markOffline();
      return [];
    }
  }

  async getEvent(id: number): Promise<EventSeries> {
    if (id < 0) {
      const queued = this.offline.getQueuedCreateEvent(id);
      if (queued) return queued;
    }
    try {
      const event = await firstValueFrom(
        this.http.get<EventSeries>(`${API}/events/${id}/`),
      );
      this.offline.markOnline();
      this.offline.cacheEvent(event);
      return this.offline.applyEvent(event);
    } catch (error) {
      if (!isOfflineError(error)) throw error;
      this.offline.markOffline();
      if (this.offline.isEventDeleted(id)) {
        throw new Error('Este evento se ha eliminado sin conexión.');
      }
      const cached = this.offline.getCachedEvent(id) ?? this.offline.getQueuedCreateEvent(id);
      if (!cached) throw error;
      return this.offline.applyEvent(cached);
    }
  }

  async createEvent(payload: EventPayload): Promise<EventSeries> {
    const clientMutationId = this.newMutationId();
    const body = { ...payload, client_mutation_id: clientMutationId };
    try {
      const event = await firstValueFrom(
        this.http.post<EventSeries>(`${API}/events/`, body),
      );
      this.offline.markOnline();
      this.offline.cacheEvent(event);
      this.refreshService.bump();
      return event;
    } catch (error) {
      if (!isOfflineError(error)) throw error;
      this.offline.markOffline();
      const event = this.offline.queueCreateEvent(payload, clientMutationId);
      this.refreshService.bump();
      return event;
    }
  }

  async updateEvent(id: number, payload: Partial<EventPayload>): Promise<EventSeries> {
    try {
      const event = await firstValueFrom(
        this.http.patch<EventSeries>(`${API}/events/${id}/`, payload),
      );
      this.offline.markOnline();
      this.offline.cacheEvent(event);
      this.refreshService.bump();
      return event;
    } catch (error) {
      if (!isOfflineError(error)) throw error;
      this.offline.markOffline();
      const updated = this.offline.queueUpdateEvent(id, payload);
      if (!updated) throw error;
      this.refreshService.bump();
      return updated;
    }
  }

  async deleteEvent(id: number): Promise<void> {
    try {
      await firstValueFrom(this.http.delete<void>(`${API}/events/${id}/`));
      this.offline.markOnline();
      this.offline.removeEventCaches(id);
      this.refreshService.bump();
    } catch (error) {
      if (!isOfflineError(error)) throw error;
      this.offline.markOffline();
      this.offline.queueDeleteEvent(id);
      this.refreshService.bump();
    }
  }

  async getOccurrences(query: OccurrenceQuery = {}): Promise<Occurrence[]> {
    try {
      const occurrences = await firstValueFrom(
        this.http.get<Occurrence[]>(`${API}/occurrences/`, {
          params: this.params(query),
        }),
      );
      this.offline.markOnline();
      this.offline.cacheOccurrences(query, occurrences);
      return this.offline.applyOccurrenceOverlays(occurrences, query);
    } catch (error) {
      if (!isOfflineError(error)) throw error;
      this.offline.markOffline();
      const cached = this.offline.getCachedOccurrences(query);
      if (cached || this.offline.pendingCount() > 0) {
        return this.offline.applyOccurrenceOverlays(cached ?? [], query);
      }
      throw error;
    }
  }

  async getOccurrence(id: number): Promise<Occurrence> {
    try {
      const occurrence = await firstValueFrom(
        this.http.get<Occurrence>(`${API}/occurrences/${id}/`),
      );
      this.offline.markOnline();
      this.offline.cacheOccurrence(occurrence);
      return this.offline.applyOneOccurrence(occurrence);
    } catch (error) {
      if (!isOfflineError(error)) throw error;
      this.offline.markOffline();
      const cached = this.offline.getCachedOccurrence(id);
      if (!cached) throw error;
      return this.offline.applyOneOccurrence(cached);
    }
  }

  async getEventOccurrences(id: number): Promise<Occurrence[]> {
    if (id < 0) {
      const queued = this.offline.getQueuedCreateOccurrence(id);
      return queued ? [queued] : [];
    }
    try {
      const occurrences = await firstValueFrom(
        this.http.get<Occurrence[]>(`${API}/events/${id}/occurrences/`),
      );
      this.offline.markOnline();
      this.offline.cacheEventOccurrences(id, occurrences);
      return this.offline.applyOccurrenceOverlays(occurrences, {
        event: id,
        filter: 'all',
      });
    } catch (error) {
      if (!isOfflineError(error)) throw error;
      this.offline.markOffline();
      const cached = this.offline.getCachedEventOccurrences(id);
      if (!cached) throw error;
      return this.offline.applyOccurrenceOverlays(cached, {
        event: id,
        filter: 'all',
      });
    }
  }

  async complete(id: number, completed = true): Promise<Occurrence> {
    if (id < 0) {
      throw new Error('Este evento se sincronizará cuando vuelva la conexión.');
    }
    const clientMutationId = this.newMutationId();
    try {
      const result = await firstValueFrom(
        this.http.post<Occurrence>(`${API}/occurrences/${id}/complete/`, {
          completed,
          client_mutation_id: clientMutationId,
        }),
      );
      this.offline.markOnline();
      this.offline.cacheOccurrence(result);
      this.refreshService.bump();
      return result;
    } catch (error) {
      if (!isOfflineError(error)) throw error;
      this.offline.markOffline();
      const cached = this.offline.getCachedOccurrence(id);
      if (!cached) throw error;
      this.offline.queueComplete(id, completed, clientMutationId);
      const updated = this.offline.applyOneOccurrence(cached);
      this.refreshService.bump();
      return updated;
    }
  }

  async snooze(id: number, body: { minutes?: number; until?: string }): Promise<Occurrence> {
    if (id < 0) {
      throw new Error('Este evento se sincronizará cuando vuelva la conexión.');
    }
    const clientMutationId = this.newMutationId();
    try {
      const result = await firstValueFrom(
        this.http.post<Occurrence>(`${API}/occurrences/${id}/snooze/`, {
          ...body,
          client_mutation_id: clientMutationId,
        }),
      );
      this.offline.markOnline();
      this.offline.cacheOccurrence(result);
      this.refreshService.bump();
      return result;
    } catch (error) {
      if (!isOfflineError(error)) throw error;
      this.offline.markOffline();
      const cached = this.offline.getCachedOccurrence(id);
      if (!cached) throw error;
      this.offline.queueSnooze(id, body, clientMutationId);
      const updated = this.offline.applyOneOccurrence(cached);
      this.refreshService.bump();
      return updated;
    }
  }

  async getCouple(): Promise<Couple> {
    try {
      const couple = await firstValueFrom(this.http.get<Couple>(`${API}/auth/couple/`));
      this.offline.markOnline();
      this.offline.cacheCouple(couple);
      return couple;
    } catch (error) {
      if (!isOfflineError(error)) throw error;
      this.offline.markOffline();
      const cached = this.offline.getCachedCouple();
      if (!cached) throw error;
      return cached;
    }
  }

  async rotateInvite(): Promise<Couple> {
    try {
      return await firstValueFrom(
        this.http.post<Couple>(`${API}/auth/couple/rotate-invite/`, {}),
      );
    } catch (error) {
      if (isOfflineError(error)) {
        this.offline.markOffline();
        throw new Error('Necesitas conexión para renovar el código de invitación.');
      }
      throw error;
    }
  }

  private newMutationId(): string {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  private params(query: OccurrenceQuery): HttpParams {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        params = params.set(key, String(value));
      }
    }
    return params;
  }
}
