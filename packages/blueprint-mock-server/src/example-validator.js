/**
 * Errors from checking a record against its schema, in the form the mock
 * reports them.
 */

/**
 * Errors from a validator ajv already compiled.
 *
 * A contract set still carries its `$ref`s: ajv needs to know which document
 * a schema came from to resolve a relative ref out of it, and a detached
 * schema object does not say (#448). So the caller resolves the validator by
 * pointer, through `schema-registry`, and hands it here.
 *
 * `missingProperty` is carried through because the message alone does not say
 * which property is missing in a form a caller can match on, and a caller that
 * knows some properties are never stored needs to tell those apart.
 *
 * @param {import('ajv').ValidateFunction} validateFn
 * @param {object} value - The example record
 * @returns {Array<{instancePath: string, message: string, missingProperty?: string}>}
 */
export function errorsFrom(validateFn, value) {
  if (validateFn(value)) return [];
  return (validateFn.errors || []).map((err) => {
    // Name the field a closed schema refused, which ajv keeps out of its message.
    const extra = err.params?.unevaluatedProperty ?? err.params?.additionalProperty;
    return {
      instancePath: err.instancePath || '',
      message: extra ? `${err.message}: ${extra}` : err.message,
      missingProperty: err.params?.missingProperty,
      unevaluatedProperty: extra,
    };
  });
}
