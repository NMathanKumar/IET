import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Attribute, newImageTemplate } from '../infra/constructs/table-change-pipe';

describe('newImageTemplate', () => {
  it('reads a string in quotes and a number without them, each from under its DynamoDB type', () => {
    const template: string = newImageTemplate({
      id: Attribute.STRING,
      basePrice: Attribute.NUMBER,
    });
    assert.equal(template, '{"id":"<$.dynamodb.NewImage.id.S>","basePrice":<$.dynamodb.NewImage.basePrice.N>}');
  });

  it('reads a number that a row can be without in quotes: nothing in its place still gives valid JSON', () => {
    const template: string = newImageTemplate({ amount: Attribute.OPTIONAL_NUMBER });
    assert.equal(template, '{"amount":"<$.dynamodb.NewImage.amount.N>"}');
  });

  it('reads the attributes of a map from under the map, at any depth', () => {
    const template: string = newImageTemplate({ product: { fee: { currency: Attribute.STRING } } });
    assert.equal(template, '{"product":{"fee":{"currency":"<$.dynamodb.NewImage.product.M.fee.M.currency.S>"}}}');
  });
});
