import morgan from 'morgan';

// Like morgan's 'dev', minus the query string: it holds what people search their notes for
morgan.token('path', (req) => (req as { originalUrl?: string }).originalUrl?.split('?')[0] ?? '-');

export const requestLog = morgan(':method :path :status :response-time ms', {
  skip: () => process.env.NODE_ENV === 'test',
});
