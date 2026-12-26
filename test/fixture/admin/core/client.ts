export abstract class Endpoints { static readonly buy = 'books/buy'; static readonly quote = 'books/quote'; static readonly list = 'books/list'; }
export class Answer<T = any> {
  private _all: any = {};
  constructor(text: string) { this._all = JSON.parse(text); }
  get isSuccess(): boolean { return this._all.status === 'success'; }
  get dataMap(): any { return this._all.payload; }
  getData<T>(): T { return this._all.payload as T; }
}
export class ApiClient {
  async post<T = any>(path: string, body?: Record<string, any>, options?: { baseURL?: string }): Promise<Answer<T>> {
    const url = this.buildUrl(path, options?.baseURL);
    const response = await fetch(url, { method: 'POST', body: JSON.stringify(body || {}) });
    const text = await response.text();
    const answer = new Answer<T>(text);
    if (!response.ok) return Answer.fail('x');
    return answer;
  }
  private buildUrl(path: string, baseURL?: string): string {
    if (baseURL) return `${baseURL}${path}`;
    return `/api/proxy/${path}`;
  }
}
export const apiClient = new ApiClient();
