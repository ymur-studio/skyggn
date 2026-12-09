package dashboards

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"strings"
)

// encode gives the bytes of a dashboard file: the value as JSON, each object's keys in the order
// the value marshals them, two spaces of indent, ": " after a key, strings with no HTML escaping,
// numbers as the marshaled JSON writes them, and a newline at the end.
//
// The SDK's dashboardv2 package marshals each element (a panel), each variable and each value
// mapping with json.Marshal inside its own MarshalJSON, which escapes <, > and & as \u003c, \u003e
// and \u0026 whatever an outer encoder is told; so the JSON is read back token by token and written
// again, and a query holding > reads as written.
func encode(v any) ([]byte, error) {
	raw, err := json.Marshal(v)
	if err != nil {
		return nil, err
	}
	return rewrite(raw)
}

// rewrite writes JSON text again in the format of encode, keeping every object's key order.
func rewrite(raw []byte) ([]byte, error) {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	w := &writer{dec: dec}
	tok, err := dec.Token()
	if err != nil {
		return nil, err
	}
	if err := w.value(tok, 0); err != nil {
		return nil, err
	}
	if _, err := dec.Token(); err != io.EOF {
		return nil, errors.New("text after the JSON value")
	}
	w.out.WriteByte('\n')
	return w.out.Bytes(), nil
}

type writer struct {
	dec *json.Decoder
	out bytes.Buffer
}

func (w *writer) value(tok json.Token, depth int) error {
	switch t := tok.(type) {
	case json.Delim:
		if t == '{' {
			return w.object(depth)
		}
		return w.array(depth)
	case string:
		return w.str(t)
	case json.Number:
		w.out.WriteString(t.String())
	case bool:
		if t {
			w.out.WriteString("true")
		} else {
			w.out.WriteString("false")
		}
	case nil:
		w.out.WriteString("null")
	}
	return nil
}

func (w *writer) object(depth int) error {
	w.out.WriteByte('{')
	n := 0
	for w.dec.More() {
		key, err := w.dec.Token()
		if err != nil {
			return err
		}
		w.next(n, depth+1)
		if err := w.str(key.(string)); err != nil {
			return err
		}
		w.out.WriteString(": ")
		tok, err := w.dec.Token()
		if err != nil {
			return err
		}
		if err := w.value(tok, depth+1); err != nil {
			return err
		}
		n++
	}
	return w.close('}', n, depth)
}

func (w *writer) array(depth int) error {
	w.out.WriteByte('[')
	n := 0
	for w.dec.More() {
		tok, err := w.dec.Token()
		if err != nil {
			return err
		}
		w.next(n, depth+1)
		if err := w.value(tok, depth+1); err != nil {
			return err
		}
		n++
	}
	return w.close(']', n, depth)
}

// next starts the n-th member of an object or array: a comma after the one before, a new line, and
// the indent.
func (w *writer) next(n, depth int) {
	if n > 0 {
		w.out.WriteByte(',')
	}
	w.out.WriteByte('\n')
	w.out.WriteString(strings.Repeat("  ", depth))
}

// close ends an object or array; an empty one stays on its line ({} or []).
func (w *writer) close(end byte, n, depth int) error {
	if _, err := w.dec.Token(); err != nil {
		return err
	}
	if n > 0 {
		w.out.WriteByte('\n')
		w.out.WriteString(strings.Repeat("  ", depth))
	}
	w.out.WriteByte(end)
	return nil
}

func (w *writer) str(s string) error {
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(s); err != nil {
		return err
	}
	w.out.Write(bytes.TrimSuffix(b.Bytes(), []byte("\n")))
	return nil
}
