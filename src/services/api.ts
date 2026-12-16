import {
  DemoPersona,
  MatchingPreference,
  MatchingWindowMinutes,
  MenuItem,
  Order,
  PaymentMethod,
  Restaurant,
  SharedRequest,
  StudentLocation,
} from '../types';

export interface BootstrapResponse {
  currentUser: DemoPersona;
  locations: StudentLocation[];
  users: DemoPersona[];
  restaurants: Restaurant[];
  menuItems: MenuItem[];
  carts: Record<
    string,
    Array<{
      id: string;
      name: string;
      price: number;
      quantity: number;
      isVeg: boolean;
      imageUrl: string;
      category: string;
      description: string;
    }>
  >;
}

const RAW_API_BASE_URL =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env.VITE_API_BASE_URL ?? ''
    : '';

const API_BASE_URL = RAW_API_BASE_URL.trim().replace(/\/+$/, '');

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}/api${normalizedPath}`;
}

async function requestJson<T>(
  path: string,
  userId: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('x-user-id', userId);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(buildApiUrl(path), {
      ...options,
      headers,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new Error(
      'Unable to reach the Nearby Shared Delivery backend server. Please check your connection and try again.'
    );
  }

  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  }

  if (!response.ok) {
    const msg =
      typeof parsed.error === 'string'
        ? parsed.error
        : `Request failed (${response.status})`;
    throw new Error(msg);
  }

  return parsed as T;
}

export const apiClient = {
  bootstrap(userId: string, signal?: AbortSignal) {
    return requestJson<BootstrapResponse>('/bootstrap', userId, { signal });
  },

  getCarts(userId: string, signal?: AbortSignal) {
    return requestJson<{ carts: BootstrapResponse['carts'] }>('/cart', userId, {
      signal,
    });
  },

  getMe(userId: string, signal?: AbortSignal) {
    return requestJson<{ currentUser: DemoPersona }>('/users/me', userId, {
      signal,
    });
  },

  updateMyLocation(
    userId: string,
    body: { locationId: string; customLabel?: string }
  ) {
    return requestJson<{ currentUser: DemoPersona }>(
      '/users/me/location',
      userId,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    );
  },

  updateMyPreferences(
    userId: string,
    body: {
      defaultPreference?: MatchingPreference;
      shareApproximateAreaOnly?: boolean;
      hideExactFlatNumber?: boolean;
    }
  ) {
    return requestJson<{ currentUser: DemoPersona }>(
      '/users/me/preferences',
      userId,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    );
  },

  saveCart(
    userId: string,
    restaurantId: string,
    items: Array<{ itemId: string; quantity: number }>
  ) {
    return requestJson<{ restaurantId: string; items: unknown[] }>(
      `/cart/${encodeURIComponent(restaurantId)}`,
      userId,
      {
        method: 'PUT',
        body: JSON.stringify({ items }),
      }
    );
  },

  listRequests(
    userId: string,
    params?: { restaurantId?: string; preference?: MatchingPreference },
    signal?: AbortSignal
  ) {
    const qs = new URLSearchParams();
    if (params?.restaurantId) qs.set('restaurantId', params.restaurantId);
    if (params?.preference) qs.set('preference', params.preference);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{ requests: SharedRequest[] }>(`/requests${suffix}`, userId, {
      signal,
    });
  },

  listMyRequests(userId: string, signal?: AbortSignal) {
    return requestJson<{ requests: SharedRequest[] }>('/requests/mine', userId, {
      signal,
    });
  },

  getRequest(userId: string, requestId: string, signal?: AbortSignal) {
    return requestJson<{ request: SharedRequest }>(
      `/requests/${encodeURIComponent(requestId)}`,
      userId,
      { signal }
    );
  },

  createRequest(
    userId: string,
    body: {
      restaurantId: string;
      matchingWindowMinutes: MatchingWindowMinutes;
      matchingPreference: MatchingPreference;
    }
  ) {
    return requestJson<{ request: SharedRequest }>('/requests', userId, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  joinRequest(userId: string, requestId: string) {
    return requestJson<{ request: SharedRequest }>(
      `/requests/${encodeURIComponent(requestId)}/join`,
      userId,
      { method: 'POST' }
    );
  },

  leaveRequest(userId: string, requestId: string) {
    return requestJson<{ request: SharedRequest }>(
      `/requests/${encodeURIComponent(requestId)}/leave`,
      userId,
      { method: 'POST' }
    );
  },

  confirmParticipantReady(userId: string, requestId: string) {
    return requestJson<{ request: SharedRequest }>(
      `/requests/${encodeURIComponent(requestId)}/confirm-ready`,
      userId,
      { method: 'POST' }
    );
  },

  retryRequest(userId: string, requestId: string) {
    return requestJson<{ request: SharedRequest }>(
      `/requests/${encodeURIComponent(requestId)}/retry`,
      userId,
      { method: 'POST' }
    );
  },

  listOrders(userId: string, signal?: AbortSignal) {
    return requestJson<{ orders: Order[] }>('/orders', userId, { signal });
  },

  createOrder(
    userId: string,
    body: {
      restaurantId: string;
      isShared: boolean;
      sharedRequestId?: string;
      paymentMethod: PaymentMethod;
    }
  ) {
    return requestJson<{ order: Order }>('/orders', userId, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  advanceOrder(userId: string, orderId: string) {
    return requestJson<{ order: Order }>(
      `/orders/${encodeURIComponent(orderId)}/advance`,
      userId,
      { method: 'POST' }
    );
  },

  expireRequestDemo(userId: string, requestId: string) {
    return requestJson<{ request: SharedRequest }>(
      `/demo/requests/${encodeURIComponent(requestId)}/expire`,
      userId,
      { method: 'POST' }
    );
  },

  resetDemo(userId: string, includeSampleRequests = true) {
    return requestJson<{ ok: boolean }>('/demo/reset', userId, {
      method: 'POST',
      body: JSON.stringify({ includeSampleRequests }),
    });
  },

  refreshSamples(userId: string) {
    return requestJson<{ ok: boolean }>('/demo/refresh-samples', userId, {
      method: 'POST',
    });
  },
};
