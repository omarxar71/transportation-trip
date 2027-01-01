import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { MonthlyRecord, Trip } from '../models/trip.model';
import { environment } from '../../../environments/environment';

export interface Catalogs {
  clients: Array<{ id: string; name: string }>;
  drivers: Array<{ id: string; name: string; default_vehicle_id?: string; vehicle_type?: string; plate?: string }>;
  vehicles: Array<{ id: string; type: string; plate: string }>;
  contractors: Array<{ id: string; name: string }>;
  destinations: Array<{ id: string; name: string }>;
}

@Injectable({ providedIn: 'root' })
export class RecordsService {
  records: MonthlyRecord[] = [];
  catalogs: Catalogs = { clients: [], drivers: [], vehicles: [], contractors: [], destinations: [] };
  loading = false;
  error = '';
  username = localStorage.getItem('rahma-session-user') || '';
  get authenticated(): boolean { return !!localStorage.getItem('rahma-session-token'); }
  constructor(private http: HttpClient) {}

  async login(username: string, password: string): Promise<void> {
    const response = await firstValueFrom(this.http.post<{ token: string; user: { username: string } }>(`${environment.apiUrl}/auth/login`, { username, password }));
    localStorage.setItem('rahma-session-token', response.token);
    localStorage.setItem('rahma-session-user', response.user.username);
    this.username = response.user.username;
    await this.load();
  }
  logout(): void { localStorage.removeItem('rahma-session-token'); localStorage.removeItem('rahma-session-user'); this.username = ''; this.records = []; }
  async load(): Promise<void> {
    this.loading = true;
    try {
      const [summaries, catalogs] = await Promise.all([
        firstValueFrom(this.http.get<Array<{ id: string }>>(`${environment.apiUrl}/records`)),
        firstValueFrom(this.http.get<Catalogs>(`${environment.apiUrl}/catalogs`))
      ]);
      this.catalogs = catalogs;
      this.records = await Promise.all(summaries.map(({ id }) => firstValueFrom(this.http.get<MonthlyRecord>(`${environment.apiUrl}/records/${id}`))));
      this.error = '';
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) this.logout();
      throw error;
    } finally { this.loading = false; }
  }
  async addRecord(record: Omit<MonthlyRecord, 'id' | 'trips'>): Promise<MonthlyRecord> {
    const created = await firstValueFrom(this.http.post<MonthlyRecord>(`${environment.apiUrl}/records`, record));
    const full = { ...created, trips: [] };
    this.records.unshift(full); await this.refreshCatalogsQuietly(); return full;
  }
  async saveTrip(record: MonthlyRecord, trip: Trip, editing: boolean, requestKey: string): Promise<Trip> {
    let saved: Trip;
    if (editing) saved = await firstValueFrom(this.http.put<Trip>(`${environment.apiUrl}/records/${record.id}/trips/${trip.id}`, trip));
    else saved = await firstValueFrom(this.http.post<Trip>(`${environment.apiUrl}/records/${record.id}/trips`, trip, { headers: { 'Idempotency-Key': requestKey } }));
    const index = record.trips.findIndex(item => item.id === saved.id);
    if (index < 0) record.trips.push(saved); else record.trips[index] = saved;
    await this.refreshCatalogsQuietly();
    return saved;
  }
  async deleteTrip(record: MonthlyRecord, id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`${environment.apiUrl}/records/${record.id}/trips/${id}`));
    record.trips = record.trips.filter(t => t.id !== id);
  }
  async addCatalog(kind: 'clients'|'drivers'|'contractors'|'destinations', name: string): Promise<void> {
    await firstValueFrom(this.http.post(`${environment.apiUrl}/catalogs/${kind}`, { name })); await this.refreshCatalogs();
  }
  async addVehicle(type: string, plate: string): Promise<void> {
    await firstValueFrom(this.http.post(`${environment.apiUrl}/catalogs/vehicles`, { type, plate })); await this.refreshCatalogs();
  }
  async setDefaultVehicle(driverId: string, vehicleId: string | null): Promise<void> {
    await firstValueFrom(this.http.put(`${environment.apiUrl}/drivers/${driverId}/default-vehicle`, { vehicleId })); await this.refreshCatalogs();
  }
  async refreshCatalogs(): Promise<void> { this.catalogs = await firstValueFrom(this.http.get<Catalogs>(`${environment.apiUrl}/catalogs`)); }
  /** The save already succeeded, so a failed list refresh must not be reported as a failed save. */
  private async refreshCatalogsQuietly(): Promise<void> { try { await this.refreshCatalogs(); } catch { /* the lists refresh on the next load */ } }
  async exportRecord(id: string): Promise<Blob> { return await firstValueFrom(this.http.get(`${environment.apiUrl}/records/${id}/export.xlsx`, { responseType: 'blob' })); }
  errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) return 'تعذر الاتصال بالخادم. تأكد من الإنترنت ثم حاول مرة أخرى.';
      const message = error.error?.error;
      return typeof message === 'string' ? message : 'تعذر إكمال العملية.';
    }
    return 'حدث خطأ غير متوقع.';
  }
}
