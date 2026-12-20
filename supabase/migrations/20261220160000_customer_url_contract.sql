-- Portable customer-link contract v1.
-- This pure predicate is shared by the application validator and database RPCs.
-- Keep acceptance semantics synchronized with tests/fixtures/customer-url-v1.json.
CREATE OR REPLACE FUNCTION public.is_safe_customer_url(p_value text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
DECLARE
  v_authority text;
  v_host text;
  v_port_text text;
  v_port integer;
  v_index integer;
  v_pair text;
BEGIN
  IF p_value IS NULL THEN
    RETURN false;
  END IF;

  IF p_value = '' THEN
    RETURN true;
  END IF;

  IF p_value <> pg_catalog.btrim(p_value)
     OR p_value ~ '[[:cntrl:]]'
     OR pg_catalog.strpos(p_value, pg_catalog.chr(92)) > 0 THEN
    RETURN false;
  END IF;

  IF p_value ~* '^#sec_[A-Za-z0-9_-]{1,80}$' THEN
    RETURN true;
  END IF;

  IF p_value ~* '^https://[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+(:[0-9]{1,5})?([/?#][A-Za-z0-9._~!$&''()*+,;=:@%/?#-]*)?$' THEN
    v_authority := pg_catalog.substring(p_value, '^https://([^/?#]+)');
    v_host := pg_catalog.regexp_replace(v_authority, ':[0-9]+$', '');
    IF v_host ~ '^[0-9]+(\.[0-9]+)+$' THEN
      RETURN false;
    END IF;

    v_port_text := pg_catalog.substring(v_authority, ':([0-9]+)$');
    IF v_port_text IS NOT NULL THEN
      IF pg_catalog.length(v_port_text) > 5 THEN
        RETURN false;
      END IF;
      v_port := v_port_text::integer;
      IF v_port < 1 OR v_port > 65535 THEN
        RETURN false;
      END IF;
    END IF;

    v_index := 1;
    WHILE v_index <= pg_catalog.length(p_value) LOOP
      IF pg_catalog.substr(p_value, v_index, 1) = '%' THEN
        v_pair := pg_catalog.substr(p_value, v_index + 1, 2);
        IF v_pair !~ '^[0-9A-Fa-f]{2}$' THEN
          RETURN false;
        END IF;
        v_index := v_index + 2;
      END IF;
      v_index := v_index + 1;
    END LOOP;

    RETURN true;
  END IF;

  IF p_value ~* '^mailto:[A-Za-z0-9.!#$%&''*+/=?^_{|}~-]+@[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$' THEN
    RETURN true;
  END IF;

  IF p_value ~* '^tel:\+?[0-9(). -]{5,24}$' THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

COMMENT ON FUNCTION public.is_safe_customer_url(text) IS
  'Portable customer-link acceptance contract v1; synchronized with tests/fixtures/customer-url-v1.json.';
);
    IF v_port_text IS NOT NULL THEN
      IF pg_catalog.length(v_port_text) > 5 THEN
        RETURN false;
      END IF;
      v_port := v_port_text::integer;
      IF v_port < 1 OR v_port > 65535 THEN
        RETURN false;
      END IF;
    END IF;

    v_index := 1;
    WHILE v_index <= pg_catalog.length(p_value) LOOP
      IF pg_catalog.substr(p_value, v_index, 1) = '%' THEN
        v_pair := pg_catalog.substr(p_value, v_index + 1, 2);
        IF v_pair !~ '^[0-9A-Fa-f]{2}$' THEN
          RETURN false;
        END IF;
        v_index := v_index + 2;
      END IF;
      v_index := v_index + 1;
    END LOOP;

    RETURN true;
  END IF;

  IF p_value ~* '^mailto:[A-Za-z0-9.!#$%&''*+/=?^_{|}~-]+@[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$' THEN
    RETURN true;
  END IF;

  IF p_value ~* '^tel:\+?[0-9(). -]{5,24}$' THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

COMMENT ON FUNCTION public.is_safe_customer_url(text) IS
  'Portable customer-link acceptance contract v1; synchronized with tests/fixtures/customer-url-v1.json.';
);
    IF v_port_text IS NOT NULL THEN
      IF pg_catalog.length(v_port_text) > 5 THEN
        RETURN false;
      END IF;
      v_port := v_port_text::integer;
      IF v_port < 1 OR v_port > 65535 THEN
        RETURN false;
      END IF;
    END IF;

    v_index := 1;
    WHILE v_index <= pg_catalog.length(p_value) LOOP
      IF pg_catalog.substr(p_value, v_index, 1) = '%' THEN
        v_pair := pg_catalog.substr(p_value, v_index + 1, 2);
        IF v_pair !~ '^[0-9A-Fa-f]{2}$' THEN
          RETURN false;
        END IF;
        v_index := v_index + 2;
      END IF;
      v_index := v_index + 1;
    END LOOP;

    RETURN true;
  END IF;

  IF p_value ~* '^mailto:[A-Za-z0-9.!#$%&''*+/=?^_{|}~-]+@[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$' THEN
    RETURN true;
  END IF;

  IF p_value ~* '^tel:\+?[0-9(). -]{5,24}$' THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

COMMENT ON FUNCTION public.is_safe_customer_url(text) IS
  'Portable customer-link acceptance contract v1; synchronized with tests/fixtures/customer-url-v1.json.';
);
    IF v_port_text IS NOT NULL THEN
      IF pg_catalog.length(v_port_text) > 5 THEN
        RETURN false;
      END IF;
      v_port := v_port_text::integer;
      IF v_port < 1 OR v_port > 65535 THEN
        RETURN false;
      END IF;
    END IF;

    v_index := 1;
    WHILE v_index <= pg_catalog.length(p_value) LOOP
      IF pg_catalog.substr(p_value, v_index, 1) = '%' THEN
        v_pair := pg_catalog.substr(p_value, v_index + 1, 2);
        IF v_pair !~ '^[0-9A-Fa-f]{2}$' THEN
          RETURN false;
        END IF;
        v_index := v_index + 2;
      END IF;
      v_index := v_index + 1;
    END LOOP;

    RETURN true;
  END IF;

  IF p_value ~* '^mailto:[A-Za-z0-9.!#$%&''*+/=?^_{|}~-]+@[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$' THEN
    RETURN true;
  END IF;

  IF p_value ~* '^tel:\+?[0-9(). -]{5,24}$' THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

COMMENT ON FUNCTION public.is_safe_customer_url(text) IS
  'Portable customer-link acceptance contract v1; synchronized with tests/fixtures/customer-url-v1.json.';
