import { getProducts } from '@services/product';
import { apiGet } from '@services/apiClient';

jest.mock('@services/apiClient', () => ({
  apiGet: jest.fn(),
}));

const mockApiGet = jest.mocked(apiGet);

describe('product service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns products from GET /public/v1/products', async () => {
    const products = [{ id: 'p1', name: 'IDP English Test' }];
    mockApiGet.mockResolvedValue({ data: products } as never);

    await expect(getProducts()).resolves.toEqual(products);
    expect(mockApiGet).toHaveBeenCalledWith('/public/v1/products');
  });

  it('throws when no data is returned', async () => {
    mockApiGet.mockResolvedValue({ data: undefined } as never);
    await expect(getProducts()).rejects.toThrow('Failed to fetch products: No data returned');
  });
});
