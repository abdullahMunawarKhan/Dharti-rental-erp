-- ============================================================================
-- 008: Restrict deleting allocated / referenced small tools
--
-- Two database-level guards so a tool can never be deleted while it is out
-- with a farmer or tied to completed rent history:
--   1. `small_tool_rentals.tool_id` FK uses explicit `ON DELETE RESTRICT`.
--   2. A BEFORE DELETE trigger on `small_tools` rejects deleting any row that
--      is currently rented / allocated (status = 'rented' or holder fields set).
-- Safe to re-run.
-- ============================================================================

-- 1. Enforce ON DELETE RESTRICT on small_tool_rentals(tool_id) -> small_tools(id).
ALTER TABLE public.small_tool_rentals
    DROP CONSTRAINT IF EXISTS small_tool_rentals_tool_id_fkey;

ALTER TABLE public.small_tool_rentals
    ADD CONSTRAINT small_tool_rentals_tool_id_fkey
    FOREIGN KEY (tool_id) REFERENCES public.small_tools(id) ON DELETE RESTRICT;

-- 2. Block deleting a tool while it is currently allocated / rented.
CREATE OR REPLACE FUNCTION public.prevent_delete_allocated_small_tool()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.status = 'rented'
       OR OLD.booking_code IS NOT NULL
       OR OLD.farmer_name IS NOT NULL THEN
        RAISE EXCEPTION 'Cannot delete small tool % (%): it is currently allocated to a farmer. Return it first.',
            OLD.name, OLD.code
            USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS small_tools_prevent_delete_allocated ON public.small_tools;

CREATE TRIGGER small_tools_prevent_delete_allocated
    BEFORE DELETE ON public.small_tools
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_delete_allocated_small_tool();
