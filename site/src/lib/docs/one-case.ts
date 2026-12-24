/** One real conformance case, as the vectors page prints it. */
import cases from '../../../../packages/payvol-conformance/vectors/validate.json';

const found = cases.find((c) => c.id === 'validate-0005');
if (!found) throw new Error('docs: the case the vectors page prints is gone.');
export const oneCase = found;
